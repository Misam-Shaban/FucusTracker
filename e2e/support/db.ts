import { fromZonedTime } from 'date-fns-tz';
import postgres from 'postgres';

import { requireEnv } from './env';

/**
 * Direct DB access for test setup / assertions. Only ever touches rows that
 * belong to the e2e users or e2e projects — never seed or real data.
 */
let client: postgres.Sql | null = null;
export function sql(): postgres.Sql {
  client ??= postgres(requireEnv('DATABASE_URL'), { prepare: false, max: 2, onnotice: () => {} });
  return client;
}

export async function closeDb(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = null;
}

export const TZ = 'Asia/Karachi';

/** Remove everything the e2e users created so each test starts clean. */
export async function resetUserData(userIds: string[]): Promise<void> {
  const db = sql();
  await db`delete from time_entries where user_id = any(${userIds})`;
  await db`delete from timesheets where user_id = any(${userIds})`;
  await db`delete from notifications where recipient_id = any(${userIds})`;
  await db`delete from away_entries where user_id = any(${userIds})`;
  await db`delete from attendance_records where user_id = any(${userIds})`;
}

/** Put the e2e users' clock settings back to what global setup provisions. */
export async function restoreUserSettings(userIds: string[]): Promise<void> {
  await sql()`
    update users set timezone = ${TZ}, working_days = '{1,2,3,4,5}'::smallint[]
    where id = any(${userIds})`;
}

type EntrySeed = {
  orgId: string;
  userId: string;
  projectId: string | null;
  entryDate: string; // yyyy-MM-dd (user-local)
  weekStart: string;
  start?: string; // HH:mm local
  end?: string; // HH:mm local (<= start → next day)
  durationSeconds?: number;
  description?: string;
  isIdle?: boolean;
  source?: 'manual' | 'timer' | 'desktop_agent';
};

/** Insert a finished entry and keep the week's timesheet row/total in sync. */
export async function insertEntry(e: EntrySeed): Promise<string> {
  const db = sql();
  let startTime: Date | null = null;
  let endTime: Date | null = null;
  let duration = e.durationSeconds ?? 0;
  if (e.start && e.end) {
    startTime = fromZonedTime(`${e.entryDate}T${e.start}:00`, TZ);
    endTime = fromZonedTime(`${e.entryDate}T${e.end}:00`, TZ);
    if (endTime <= startTime) endTime = new Date(endTime.getTime() + 86_400_000);
    duration = Math.floor((endTime.getTime() - startTime.getTime()) / 1000);
  }
  const [row] = await db<{ id: string }[]>`
    insert into time_entries
      (organization_id, user_id, project_id, entry_date, week_start_date, start_time, end_time,
       duration_seconds, description, is_idle, source)
    values
      (${e.orgId}, ${e.userId}, ${e.projectId}, ${e.entryDate}, ${e.weekStart}, ${startTime}, ${endTime},
       ${duration}, ${e.description ?? ''}, ${e.isIdle ?? false}, ${e.source ?? 'manual'})
    returning id`;
  await ensureTimesheet(e.orgId, e.userId, e.weekStart);
  await recomputeTotal(e.userId, e.weekStart);
  return row!.id;
}

export async function ensureTimesheet(orgId: string, userId: string, weekStart: string) {
  await sql()`
    insert into timesheets (organization_id, user_id, week_start_date)
    values (${orgId}, ${userId}, ${weekStart})
    on conflict (user_id, week_start_date) do nothing`;
}

async function recomputeTotal(userId: string, weekStart: string) {
  await sql()`
    update timesheets set total_seconds = (
      select coalesce(sum(duration_seconds), 0)::int from time_entries
      where user_id = ${userId} and week_start_date = ${weekStart}
        and is_idle = false
        and not (start_time is not null and end_time is null)
    )
    where user_id = ${userId} and week_start_date = ${weekStart}`;
}

export async function setTimesheetStatus(
  orgId: string,
  userId: string,
  weekStart: string,
  status: 'draft' | 'submitted' | 'approved' | 'rejected',
  rejectionReason: string | null = null,
) {
  await ensureTimesheet(orgId, userId, weekStart);
  await sql()`
    update timesheets
    set status = ${status},
        rejection_reason = ${rejectionReason},
        submitted_at = ${status === 'draft' ? null : new Date()}
    where user_id = ${userId} and week_start_date = ${weekStart}`;
}

export async function getTimesheet(userId: string, weekStart: string) {
  const [row] = await sql()<{ status: string; total_seconds: number; rejection_reason: string | null }[]>`
    select status, total_seconds, rejection_reason from timesheets
    where user_id = ${userId} and week_start_date = ${weekStart}`;
  return row ?? null;
}

export type EntryRow = {
  id: string;
  project_id: string | null;
  entry_date: string;
  start_time: Date | null;
  end_time: Date | null;
  duration_seconds: number;
  description: string;
  is_idle: boolean;
  source: string;
};

export async function listEntries(userId: string): Promise<EntryRow[]> {
  return sql()<EntryRow[]>`
    select id, project_id, to_char(entry_date, 'YYYY-MM-DD') as entry_date, start_time, end_time,
           duration_seconds, description, is_idle, source
    from time_entries where user_id = ${userId} order by created_at`;
}

/** Move a running timer's start back in time (avoids sleeping 60s+ in tests). */
export async function backdateRunningTimer(userId: string, seconds: number) {
  await sql()`
    update time_entries set start_time = start_time - make_interval(secs => ${seconds})
    where user_id = ${userId} and source = 'timer' and end_time is null`;
}

export async function listNotifications(recipientId: string) {
  return sql()<{ type: string; link: string | null }[]>`
    select type, link from notifications where recipient_id = ${recipientId}`;
}

// ─── Approvals ──────────────────────────────────────────────────────────────

export async function getTimesheetId(userId: string, weekStart: string): Promise<string> {
  const [row] = await sql()<{ id: string }[]>`
    select id from timesheets where user_id = ${userId} and week_start_date = ${weekStart}`;
  if (!row) throw new Error(`No timesheet for ${userId} / ${weekStart}`);
  return row.id;
}

// ─── Attendance ─────────────────────────────────────────────────────────────

export type OrgHours = {
  officeStart: number; // minutes after midnight
  officeEnd: number;
  grace: number;
  lunchStart: number;
  lunchEnd: number;
};

const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h! * 60 + m!;
};

/** The org's real office hours (read, never changed, by the tests). */
export async function getOrgHours(orgId: string): Promise<OrgHours> {
  const [o] = await sql()<
    { s: string; e: string; g: number; ls: string; le: string }[]
  >`select office_start_time::text as s, office_end_time::text as e, grace_period_minutes as g,
           lunch_start_time::text as ls, lunch_end_time::text as le
    from organizations where id = ${orgId}`;
  if (!o) throw new Error('Org not found');
  return {
    officeStart: toMinutes(o.s),
    officeEnd: toMinutes(o.e),
    grace: o.g,
    lunchStart: toMinutes(o.ls),
    lunchEnd: toMinutes(o.le),
  };
}

export async function setUserClock(
  userId: string,
  opts: { timezone?: string; workingDays?: number[]; joinedAt?: Date },
): Promise<void> {
  const db = sql();
  if (opts.timezone) await db`update users set timezone = ${opts.timezone} where id = ${userId}`;
  if (opts.workingDays) {
    await db`update users set working_days = ${`{${opts.workingDays.join(',')}}`}::smallint[] where id = ${userId}`;
  }
  if (opts.joinedAt) await db`update users set joined_at = ${opts.joinedAt} where id = ${userId}`;
}

export async function insertAttendance(r: {
  orgId: string;
  userId: string;
  date: string;
  clockInAt: Date | null;
  clockOutAt?: Date | null;
  status: 'present' | 'late' | 'absent' | 'half_day';
  lateMinutes?: number;
  workedSeconds?: number;
}): Promise<string> {
  const [row] = await sql()<{ id: string }[]>`
    insert into attendance_records
      (organization_id, user_id, record_date, clock_in_at, clock_out_at, status, late_minutes,
       total_worked_seconds)
    values (${r.orgId}, ${r.userId}, ${r.date}, ${r.clockInAt}, ${r.clockOutAt ?? null}, ${r.status},
            ${r.lateMinutes ?? 0}, ${r.workedSeconds ?? 0})
    returning id`;
  return row!.id;
}

export async function deleteAttendance(userId: string, date: string): Promise<void> {
  await sql()`delete from attendance_records where user_id = ${userId} and record_date = ${date}`;
}

export type AttendanceRow = {
  status: string;
  late_minutes: number;
  clock_in_at: Date | null;
  clock_out_at: Date | null;
  total_worked_seconds: number;
};

export async function getAttendance(userId: string, date: string): Promise<AttendanceRow | null> {
  const [row] = await sql()<AttendanceRow[]>`
    select status, late_minutes, clock_in_at, clock_out_at, total_worked_seconds
    from attendance_records where user_id = ${userId} and record_date = ${date}`;
  return row ?? null;
}

export async function insertAwayEntry(a: {
  orgId: string;
  userId: string;
  date: string;
  start: string; // HH:mm local (TZ)
  end: string;
  reason: 'break' | 'meeting' | 'personal' | 'other';
}): Promise<void> {
  const startTime = fromZonedTime(`${a.date}T${a.start}:00`, TZ);
  const endTime = fromZonedTime(`${a.date}T${a.end}:00`, TZ);
  await sql()`
    insert into away_entries
      (organization_id, user_id, entry_date, start_time, end_time, duration_seconds, reason)
    values (${a.orgId}, ${a.userId}, ${a.date}, ${startTime}, ${endTime},
            ${Math.floor((endTime.getTime() - startTime.getTime()) / 1000)}, ${a.reason})`;
}

/**
 * Holidays are org-wide, so tests only ever add one named `E2E …` on a date that
 * has none, and always remove it again (see deleteE2EHolidays).
 */
export async function holidayExistsOn(orgId: string, date: string): Promise<boolean> {
  const [row] = await sql()`select 1 from holidays where organization_id = ${orgId} and date = ${date}`;
  return Boolean(row);
}

export async function insertHoliday(orgId: string, date: string, name: string): Promise<void> {
  await sql()`insert into holidays (organization_id, name, date) values (${orgId}, ${name}, ${date})`;
}

export async function deleteE2EHolidays(orgId: string): Promise<void> {
  await sql()`delete from holidays where organization_id = ${orgId} and name like 'E2E %'`;
}

// ─── Projects ───────────────────────────────────────────────────────────────

/** Projects created by the projects spec are all named `E2E PR …`. */
export const E2E_PROJECT_PREFIX = 'E2E PR ';

export async function deleteE2ETestProjects(orgId: string): Promise<void> {
  const db = sql();
  const like = `${E2E_PROJECT_PREFIX}%`;
  await db`delete from project_members where project_id in
             (select id from projects where organization_id = ${orgId} and name like ${like})`;
  await db`delete from projects where organization_id = ${orgId} and name like ${like}`;
}

export async function insertProject(orgId: string, createdBy: string, name: string, code: string) {
  const [row] = await sql()<{ id: string }[]>`
    insert into projects (organization_id, name, code, color, status, created_by)
    values (${orgId}, ${name}, ${code}, '#0ea5e9', 'active', ${createdBy}) returning id`;
  return row!.id;
}

export async function listProjectsByName(orgId: string, name: string) {
  return sql()<{ id: string; code: string | null }[]>`
    select id, code from projects where organization_id = ${orgId} and name = ${name}`;
}

export async function listProjectMembers(projectId: string) {
  return sql()<{ user_id: string; role_in_project: string }[]>`
    select user_id, role_in_project from project_members where project_id = ${projectId}`;
}

// ─── Org settings (shared org: snapshot before a test, restore after) ───────

export type OrgSettingsSnapshot = Record<string, unknown>;

const ORG_SETTING_COLUMNS = [
  'office_start_time',
  'office_end_time',
  'grace_period_minutes',
  'lunch_start_time',
  'lunch_end_time',
  'default_working_days',
  'screenshot_enabled',
  'screenshot_interval_minutes',
  'screenshot_retention_days',
  'sensitive_patterns',
] as const;

export async function snapshotOrgSettings(orgId: string): Promise<OrgSettingsSnapshot> {
  const [row] = await sql()`select ${sql()(ORG_SETTING_COLUMNS as unknown as string[])}
                            from organizations where id = ${orgId}`;
  if (!row) throw new Error('Org not found');
  return { ...row };
}

export async function restoreOrgSettings(orgId: string, snap: OrgSettingsSnapshot): Promise<void> {
  await sql()`update organizations set ${sql()(snap, ...(ORG_SETTING_COLUMNS as unknown as string[]))}
              where id = ${orgId}`;
}

// ─── Computer activities ────────────────────────────────────────────────────

export async function deleteActivityData(userIds: string[]): Promise<void> {
  const db = sql();
  await db`delete from screenshots where user_id = any(${userIds})`;
  await db`delete from activity_samples where user_id = any(${userIds})`;
}

export async function getCategoryByType(orgId: string, type: 'productive' | 'neutral' | 'unproductive') {
  const [row] = await sql()<{ id: string; name: string }[]>`
    select id, name from activity_categories
    where organization_id = ${orgId} and productivity_type = ${type}
    order by is_default desc, name limit 1`;
  if (!row) throw new Error(`No ${type} category in the org`);
  return row;
}

/** `minutes` consecutive 1-minute samples ending ~1h ago, all on the same app/domain. */
export async function insertActivitySamples(s: {
  orgId: string;
  userId: string;
  app: string;
  domain?: string | null;
  minutes: number;
  categoryId?: string | null;
  idle?: boolean;
  /** Minutes before now at which the run of samples ends (keeps runs from colliding). */
  endMinutesAgo: number;
}): Promise<void> {
  const db = sql();
  const end = Math.floor(Date.now() / 60_000) - s.endMinutesAgo;
  for (let i = 0; i < s.minutes; i++) {
    const at = new Date((end - i) * 60_000);
    await db`
      insert into activity_samples
        (organization_id, user_id, sample_at, active_app, active_domain, is_idle, idle_seconds, category_id)
      values (${s.orgId}, ${s.userId}, ${at}, ${s.app}, ${s.domain ?? null}, ${s.idle ?? false},
              ${s.idle ? 60 : 0}, ${s.categoryId ?? null})`;
  }
}

// ─── Notifications ──────────────────────────────────────────────────────────

export async function insertNotification(n: {
  orgId: string;
  recipientId: string;
  type: string;
  title: string;
  link?: string | null;
  isRead?: boolean;
  createdAt?: Date;
}): Promise<string> {
  const [row] = await sql()<{ id: string }[]>`
    insert into notifications (organization_id, recipient_id, type, title, link, is_read, created_at)
    values (${n.orgId}, ${n.recipientId}, ${n.type}, ${n.title}, ${n.link ?? null}, ${n.isRead ?? false},
            ${n.createdAt ?? new Date()})
    returning id`;
  return row!.id;
}

export async function countUnread(recipientId: string): Promise<number> {
  const [row] = await sql()<{ n: number }[]>`
    select count(*)::int as n from notifications where recipient_id = ${recipientId} and is_read = false`;
  return row!.n;
}

export async function isNotificationRead(id: string): Promise<boolean> {
  const [row] = await sql()<{ is_read: boolean }[]>`select is_read from notifications where id = ${id}`;
  return row?.is_read ?? false;
}
