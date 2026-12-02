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
