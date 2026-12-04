import 'server-only';

import { and, count, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';

import {
  computeWorkedSeconds,
  findHoliday,
  isWorkingDay,
  weekdayOfDateKey,
  type OfficeHours,
} from '@/lib/attendance';
import { db } from '@/lib/db';
import {
  attendanceRecords,
  auditLogs,
  notifications,
  projects,
  timeEntries,
  timesheets,
  users,
  type JsonObject,
  type NotificationType,
  type Role,
  type User,
} from '@/lib/db/schema';
import type { Actor } from '@/lib/permissions';
import { getOrgAttendanceSettings, getTodayAttendance, listHolidaysInRange } from '@/lib/queries/attendance.queries';
import { getNotificationsPreview } from '@/lib/queries/notifications.queries';
import { getActiveTimer, getWeekStatus } from '@/lib/queries/timesheet.queries';
import { secondsToHours } from '@/lib/time';
import { DEFAULT_WEEKLY_CAPACITY_HOURS } from '@/lib/timesheet';
import { getWeekStartDateKey, todayDateKey } from '@/lib/week';
import type {
  ActivityFeedItem,
  AdminDashboardData,
  AttendanceTodaySummary,
  DashboardUser,
  DashboardWarning,
  EmployeeDashboardData,
  ManagerDashboardData,
  MyClockStatus,
  RecentEntry,
  TeamTodayRow,
  TeamWeekRow,
} from '@/types/dashboard';

/**
 * Dashboard aggregates (modules/dashboard.md §3). Each endpoint is one call;
 * independent reads run in parallel. Every query is org-scoped; team scope is
 * Manager → direct reports, Admin → whole org.
 */

const sumInt = (col: SQL | typeof timeEntries.durationSeconds) =>
  sql<number>`coalesce(sum(${col}), 0)::int`;

function dashboardUser(u: User): DashboardUser {
  return { fullName: u.fullName, email: u.email, role: u.role, timezone: u.timezone };
}

const displayName = (u: { fullName: string | null; email: string } | undefined) =>
  u ? (u.fullName ?? u.email) : null;

/** The viewer's clock state for their local today (one indexed lookup). */
async function getMyClockStatus(user: User, now: Date): Promise<MyClockStatus> {
  const [r] = await db
    .select({ clockInAt: attendanceRecords.clockInAt, clockOutAt: attendanceRecords.clockOutAt })
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.organizationId, user.organizationId),
        eq(attendanceRecords.userId, user.id),
        eq(attendanceRecords.recordDate, todayDateKey(user.timezone, now)),
      ),
    )
    .limit(1);
  return {
    clockedIn: Boolean(r?.clockInAt),
    clockedOut: Boolean(r?.clockOutAt),
    clockInAt: r?.clockInAt?.toISOString() ?? null,
  };
}

// ─── Employee ───────────────────────────────────────────────────────────────

export async function getEmployeeDashboard(
  user: User,
  now = new Date(),
): Promise<EmployeeDashboardData> {
  const weekStart = getWeekStartDateKey(now, user.timezone);
  const ownWeek = and(
    eq(timeEntries.organizationId, user.organizationId),
    eq(timeEntries.userId, user.id),
    eq(timeEntries.weekStartDate, weekStart),
    eq(timeEntries.isIdle, false),
  );

  const [attendance, timer, [week], recent, timesheetStatus, notificationsPreview] =
    await Promise.all([
      getTodayAttendance(user, now),
      getActiveTimer(user),
      db
        .select({
          totalSeconds: sumInt(timeEntries.durationSeconds),
          billableSeconds: sumInt(
            sql`case when ${timeEntries.isBillable} then ${timeEntries.durationSeconds} else 0 end`,
          ),
          entryCount: sql<number>`count(*) filter (where ${timeEntries.durationSeconds} > 0)::int`,
        })
        .from(timeEntries)
        .where(ownWeek),
      db
        .select({
          id: timeEntries.id,
          projectName: projects.name,
          projectColor: projects.color,
          description: timeEntries.description,
          durationSeconds: timeEntries.durationSeconds,
          entryDate: timeEntries.entryDate,
        })
        .from(timeEntries)
        .leftJoin(projects, eq(projects.id, timeEntries.projectId))
        .where(
          and(
            eq(timeEntries.organizationId, user.organizationId),
            eq(timeEntries.userId, user.id),
            eq(timeEntries.isIdle, false),
            // Exclude a running timer (no duration yet).
            sql`${timeEntries.durationSeconds} > 0`,
          ),
        )
        .orderBy(desc(timeEntries.entryDate), desc(timeEntries.startTime), desc(timeEntries.createdAt))
        .limit(5),
      getWeekStatus(user.organizationId, user.id, weekStart),
      getNotificationsPreview(user, 3),
    ]);

  const r = attendance.record;
  const clockedIn = Boolean(r?.clockInAt);
  const clockedOut = Boolean(r?.clockOutAt);
  const workedSeconds =
    r?.clockInAt && !r.clockOutAt
      ? computeWorkedSeconds(new Date(r.clockInAt), now, r.recordDate, user.timezone, attendance.office)
      : (r?.totalWorkedSeconds ?? 0);

  const weekday = weekdayOfDateKey(attendance.date);

  return {
    user: dashboardUser(user),
    today: { clockedIn, clockedOut, clockInAt: r?.clockInAt ?? null, workedSeconds },
    attendance,
    timer,
    week: {
      weekStart,
      totalSeconds: week?.totalSeconds ?? 0,
      billableSeconds: week?.billableSeconds ?? 0,
      capacityHours: user.weeklyCapacityHours || DEFAULT_WEEKLY_CAPACITY_HOURS,
      entryCount: week?.entryCount ?? 0,
    },
    recentEntries: recent satisfies RecentEntry[],
    timesheetStatus,
    isEndOfWeek: weekday === 5 || weekday === 6 || weekday === 0,
    notificationsPreview,
  };
}

// ─── Team snapshot (shared by manager + admin) ──────────────────────────────

type Member = Pick<
  User,
  'id' | 'fullName' | 'email' | 'avatarUrl' | 'timezone' | 'workingDays' | 'managerId'
>;

const memberColumns = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  avatarUrl: users.avatarUrl,
  timezone: users.timezone,
  workingDays: users.workingDays,
  managerId: users.managerId,
};

/**
 * Every timezone's local "today" lies between UTC−12 and UTC+14, so this
 * window covers all members' dates without first loading their timezones.
 */
function todayWindow(now: Date): [string, string] {
  return [todayDateKey('Etc/GMT+12', now), todayDateKey('Pacific/Kiritimati', now)];
}

type TeamTodayData = Awaited<ReturnType<typeof fetchTeamTodayData>>;

/**
 * Org attendance records + holidays for the today-window. Independent of the
 * member list, so it runs in the same parallel batch (saves a DB round trip).
 */
async function fetchTeamTodayData(organizationId: string, now: Date) {
  const [from, to] = todayWindow(now);
  const [records, holidayList] = await Promise.all([
    db
      .select({
        userId: attendanceRecords.userId,
        recordDate: attendanceRecords.recordDate,
        clockInAt: attendanceRecords.clockInAt,
        clockOutAt: attendanceRecords.clockOutAt,
        status: attendanceRecords.status,
        totalWorkedSeconds: attendanceRecords.totalWorkedSeconds,
      })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.organizationId, organizationId),
          gte(attendanceRecords.recordDate, from),
          lte(attendanceRecords.recordDate, to),
        ),
      ),
    listHolidaysInRange(organizationId, from, to),
  ]);
  return { records, holidayList };
}

/**
 * Each member's status for THEIR local today (modules/dashboard.md §5):
 * no record → absent (or off on a non-working day / holiday); clocked in
 * without clock-out → clocked_in; otherwise clocked_out.
 */
function buildTeamToday(
  members: readonly Member[],
  { records, holidayList }: TeamTodayData,
  office: OfficeHours,
  now: Date,
): { rows: TeamTodayRow[]; summary: AttendanceTodaySummary } {
  const empty = { present: 0, absent: 0, late: 0, off: 0, total: 0 };
  if (members.length === 0) return { rows: [], summary: empty };

  const dateOf = new Map(members.map((m) => [m.id, todayDateKey(m.timezone, now)]));
  const recordOf = new Map(records.map((r) => [`${r.userId}|${r.recordDate}`, r]));

  const summary = { ...empty, total: members.length };
  const rows = members.map((m): TeamTodayRow => {
    const date = dateOf.get(m.id)!;
    const r = recordOf.get(`${m.id}|${date}`);
    const offDay =
      !isWorkingDay(date, m.workingDays) ||
      Boolean(findHoliday(date, holidayList)) ||
      r?.status === 'holiday' ||
      r?.status === 'weekend';

    let status: TeamTodayRow['status'];
    let worked = 0;
    if (r?.clockInAt) {
      status = r.clockOutAt ? 'clocked_out' : 'clocked_in';
      worked = r.clockOutAt
        ? r.totalWorkedSeconds
        : computeWorkedSeconds(r.clockInAt, now, date, m.timezone, office);
      summary.present += 1;
    } else if (offDay) {
      status = 'off';
      summary.off += 1;
    } else {
      status = 'absent';
      summary.absent += 1;
    }
    const isLate = r?.status === 'late';
    if (isLate) summary.late += 1;

    return {
      userId: m.id,
      fullName: m.fullName,
      email: m.email,
      avatarUrl: m.avatarUrl,
      status,
      isLate,
      hoursToday: secondsToHours(worked),
      clockInAt: r?.clockInAt?.toISOString() ?? null,
      timezone: m.timezone,
    };
  });
  return { rows, summary };
}

/** Non-idle seconds logged per user in the org for `weekStart`. */
async function getWeekSecondsByUser(
  organizationId: string,
  weekStart: string,
): Promise<Map<string, number>> {
  const rows = await db
    .select({ userId: timeEntries.userId, seconds: sumInt(timeEntries.durationSeconds) })
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.organizationId, organizationId),
        eq(timeEntries.weekStartDate, weekStart),
        eq(timeEntries.isIdle, false),
      ),
    )
    .groupBy(timeEntries.userId);
  return new Map(rows.map((r) => [r.userId, r.seconds]));
}

/** Submitted (awaiting approval) timesheets — manager: direct reports; admin: org. */
async function getPendingApprovals(actor: Actor): Promise<{ count: number; weekStarts: string[] }> {
  const rows = await db
    .select({ weekStart: timesheets.weekStartDate })
    .from(timesheets)
    .innerJoin(
      users,
      and(eq(users.id, timesheets.userId), eq(users.organizationId, timesheets.organizationId)),
    )
    .where(
      and(
        eq(timesheets.organizationId, actor.organizationId),
        eq(timesheets.status, 'submitted'),
        actor.role === 'admin' ? undefined : eq(users.managerId, actor.id),
      ),
    );
  const weekStarts = [...new Set(rows.map((r) => r.weekStart))].sort().reverse();
  return { count: rows.length, weekStarts };
}

// ─── Manager ────────────────────────────────────────────────────────────────

/** Manager → direct reports; Admin → every active user in the org. */
export async function getManagerDashboard(
  actor: User,
  now = new Date(),
): Promise<ManagerDashboardData> {
  const weekStart = getWeekStartDateKey(now, actor.timezone);
  const memberScope = and(
    eq(users.organizationId, actor.organizationId),
    eq(users.isActive, true),
    actor.role === 'admin' ? undefined : eq(users.managerId, actor.id),
  );
  // Member ids as a subquery so per-member aggregates don't wait for the member list.
  const memberIds = db.select({ id: users.id }).from(users).where(memberScope);

  // Everything is independent → a single parallel batch (one DB round trip).
  const [
    members,
    settings,
    pendingApprovals,
    notificationsPreview,
    myStatus,
    todayData,
    weekRows,
    projectRows,
  ] = await Promise.all([
    db.select(memberColumns).from(users).where(memberScope).orderBy(users.fullName, users.email),
    getOrgAttendanceSettings(actor.organizationId),
    getPendingApprovals(actor),
    getNotificationsPreview(actor, 3),
    getMyClockStatus(actor, now),
    fetchTeamTodayData(actor.organizationId, now),
    db
      .select({ userId: timeEntries.userId, seconds: sumInt(timeEntries.durationSeconds) })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.organizationId, actor.organizationId),
          eq(timeEntries.weekStartDate, weekStart),
          eq(timeEntries.isIdle, false),
          inArray(timeEntries.userId, memberIds),
        ),
      )
      .groupBy(timeEntries.userId),
    db
      .select({
        id: projects.id,
        name: projects.name,
        color: projects.color,
        seconds: sumInt(timeEntries.durationSeconds),
      })
      .from(timeEntries)
      .innerJoin(
        projects,
        and(
          eq(projects.id, timeEntries.projectId),
          eq(projects.organizationId, timeEntries.organizationId),
        ),
      )
      .where(
        and(
          eq(timeEntries.organizationId, actor.organizationId),
          eq(timeEntries.weekStartDate, weekStart),
          eq(timeEntries.isIdle, false),
          eq(projects.status, 'active'),
          inArray(timeEntries.userId, memberIds),
        ),
      )
      .groupBy(projects.id, projects.name, projects.color)
      .orderBy(desc(sql`sum(${timeEntries.durationSeconds})`))
      .limit(6),
  ]);
  const today = buildTeamToday(members, todayData, settings, now);
  const weekByUser = new Map(weekRows.map((r) => [r.userId, r.seconds]));

  return {
    user: dashboardUser(actor),
    myStatus,
    weekStart,
    pendingApprovals,
    teamToday: today.rows,
    teamWeek: members.map((m) => ({
      userId: m.id,
      fullName: m.fullName ?? m.email,
      hours: secondsToHours(weekByUser.get(m.id) ?? 0),
    })),
    attendanceToday: today.summary,
    activeProjects: projectRows.map(({ seconds, ...p }) => ({
      ...p,
      hoursThisWeek: secondsToHours(seconds),
    })),
    notificationsPreview,
  };
}

// ─── Admin ──────────────────────────────────────────────────────────────────

const FEED_NOTIFICATION_TYPES = [
  'timesheet_submitted',
  'timesheet_approved',
  'user_joined',
] as const satisfies readonly NotificationType[];
const FEED_AUDIT_ACTIONS = ['user.role_change', 'timesheet.unlock'] as const;
const FEED_SIZE = 10;

type OrgUser = Member & { isActive: boolean; role: Role };

const str = (m: JsonObject | null, key: string): string | null => {
  const v = m?.[key];
  return typeof v === 'string' ? v : null;
};

type ActivityFeedRows = Awaited<ReturnType<typeof fetchActivityFeedRows>>;

/** Raw feed rows — independent of the user list, so fetched in the first batch. */
async function fetchActivityFeedRows(organizationId: string) {
  return Promise.all([
    db
      .select({
        id: notifications.id,
        type: notifications.type,
        recipientId: notifications.recipientId,
        actorId: notifications.actorId,
        title: notifications.title,
        metadata: notifications.metadata,
        link: notifications.link,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.organizationId, organizationId),
          inArray(notifications.type, [...FEED_NOTIFICATION_TYPES]),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(FEED_SIZE * 5),
    db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.organizationId, organizationId),
          inArray(auditLogs.action, [...FEED_AUDIT_ACTIONS]),
        ),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(FEED_SIZE),
  ]);
}

/**
 * Last 10 org events (modules/dashboard.md §5): notifications of the feed types
 * + role-change / unlock audit rows, merged by time. A submission notifies every
 * approver, so notification rows are de-duplicated per underlying event.
 */
function buildActivityFeed(
  [notes, audits]: ActivityFeedRows,
  byId: ReadonlyMap<string, OrgUser>,
): ActivityFeedItem[] {
  const name = (id: string | null | undefined) => (id ? displayName(byId.get(id)) : null);
  const items: ActivityFeedItem[] = [];
  const seen = new Set<string>();

  for (const n of notes) {
    const subject = str(n.metadata, 'timesheetId') ?? str(n.metadata, 'userId') ?? n.title;
    const key = `${n.type}|${n.actorId ?? ''}|${subject}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const week = str(n.metadata, 'weekStart');
    const weekText = week ? ` (week of ${week})` : '';
    const actor = name(n.actorId) ?? 'Someone';
    let description: string;
    let link = n.link;
    if (n.type === 'timesheet_submitted') {
      description = `${actor} submitted a timesheet${weekText}`;
    } else if (n.type === 'timesheet_approved') {
      description = `${actor} approved ${name(n.recipientId) ?? 'a user'}’s timesheet${weekText}`;
      link = week ? `/team/timesheet-approvals?week=${week}` : '/team/timesheet-approvals';
    } else {
      description = n.title;
    }
    items.push({
      id: n.id,
      type: n.type,
      description,
      actorName: name(n.actorId),
      link,
      createdAt: n.createdAt.toISOString(),
    });
  }

  for (const a of audits) {
    const actor = name(a.actorId) ?? 'Someone';
    let description: string;
    let link: string | null = null;
    if (a.action === 'user.role_change') {
      description = `${actor} changed ${name(a.targetId) ?? 'a user'}’s role from ${str(a.metadata, 'from') ?? '?'} to ${str(a.metadata, 'to') ?? '?'}`;
      link = `/team/users/${a.targetId}`;
    } else {
      const week = str(a.metadata, 'weekStart');
      description = `${actor} unlocked ${name(str(a.metadata, 'userId')) ?? 'a user'}’s timesheet${week ? ` (week of ${week})` : ''}`;
      link = week ? `/team/timesheet-approvals?week=${week}` : null;
    }
    items.push({
      id: a.id,
      type: a.action,
      description,
      actorName: name(a.actorId),
      link,
      createdAt: a.createdAt.toISOString(),
    });
  }

  return items.sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, FEED_SIZE);
}

/** Active users whose manager is deactivated → need reassignment. */
function getWarnings(orgUsers: readonly OrgUser[], byId: ReadonlyMap<string, OrgUser>) {
  const orphaned = orgUsers.filter(
    (u) => u.isActive && u.managerId && byId.get(u.managerId)?.isActive === false,
  );
  const warnings: DashboardWarning[] = [];
  if (orphaned.length > 0) {
    warnings.push({
      type: 'orphaned_reports',
      count: orphaned.length,
      userIds: orphaned.map((u) => u.id),
      message: `${orphaned.length} ${orphaned.length === 1 ? 'user needs' : 'users need'} manager reassignment (their manager is deactivated).`,
    });
  }
  return warnings;
}

export async function getAdminDashboard(
  actor: User,
  now = new Date(),
): Promise<AdminDashboardData> {
  const weekStart = getWeekStartDateKey(now, actor.timezone);
  const org = actor.organizationId;

  // Everything is independent → a single parallel batch (one DB round trip).
  const [
    orgUsers,
    settings,
    weekByUser,
    [pendingRow],
    [projectsRow],
    notificationsPreview,
    myStatus,
    todayData,
    feedRows,
  ] = await Promise.all([
      db
        .select({ ...memberColumns, isActive: users.isActive, role: users.role })
        .from(users)
        .where(eq(users.organizationId, org))
        .orderBy(users.fullName, users.email),
      getOrgAttendanceSettings(org),
      getWeekSecondsByUser(org, weekStart),
      db
        .select({ n: count() })
        .from(timesheets)
        .where(and(eq(timesheets.organizationId, org), eq(timesheets.status, 'submitted'))),
      db
        .select({ n: count() })
        .from(projects)
        .where(and(eq(projects.organizationId, org), eq(projects.status, 'active'))),
      getNotificationsPreview(actor, 3),
      getMyClockStatus(actor, now),
      fetchTeamTodayData(org, now),
      fetchActivityFeedRows(org),
    ]);

  const byId = new Map(orgUsers.map((u) => [u.id, u]));
  const active = orgUsers.filter((u) => u.isActive);

  const today = buildTeamToday(active, todayData, settings, now);
  const activityFeed = buildActivityFeed(feedRows, byId);

  // Hours this week grouped by each active user's manager.
  const byTeam = new Map<string, number>();
  for (const u of active) {
    const key = u.managerId ?? 'unassigned';
    byTeam.set(key, (byTeam.get(key) ?? 0) + (weekByUser.get(u.id) ?? 0));
  }
  const teamWeek: TeamWeekRow[] = [...byTeam.entries()]
    .map(([key, seconds]) => ({
      userId: key,
      fullName:
        key === 'unassigned' ? 'No manager' : `${displayName(byId.get(key)) ?? 'Unknown'}’s team`,
      hours: secondsToHours(seconds),
    }))
    .sort((a, b) => b.hours - a.hours);

  let orgSeconds = 0;
  for (const s of weekByUser.values()) orgSeconds += s;

  return {
    user: dashboardUser(actor),
    myStatus,
    weekStart,
    org: {
      activeUsers: active.length,
      clockedInToday: today.summary.present,
      hoursThisWeek: secondsToHours(orgSeconds),
      pendingApprovals: pendingRow?.n ?? 0,
      activeProjects: projectsRow?.n ?? 0,
    },
    teamWeek,
    attendanceToday: today.summary,
    activityFeed,
    warnings: getWarnings(orgUsers, byId),
    notificationsPreview,
  };
}
