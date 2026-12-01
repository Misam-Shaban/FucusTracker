import 'server-only';

import { and, asc, between, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import { db, type DbExecutor } from '@/lib/db';
import {
  projects,
  timeEntries,
  timesheets,
  users,
  type TimeEntry,
  type Timesheet,
  type TimesheetStatus,
  type User,
} from '@/lib/db/schema';
import { canApproveTimesheet, canEditEntriesOf, canViewUser, type Actor } from '@/lib/permissions';
import {
  DEFAULT_WEEKLY_CAPACITY_HOURS,
  findOverlap,
  isEditableStatus,
  overlapScanDates,
  type Interval,
} from '@/lib/timesheet';
import { getWeekStartDateKey } from '@/lib/week';
import type {
  ActiveTimer,
  TeamTimesheetRow,
  TimeEntryItem,
  TimesheetSummary,
} from '@/types/timesheet';

/** TimeSheet reads + transaction helpers (modules/timesheet.md §8). Always org-scoped. */

const iso = (d: Date | null) => (d ? d.toISOString() : null);

// ─── Transaction helpers ────────────────────────────────────────────────────

/**
 * Serialize writes per user for the rest of the transaction, so two concurrent
 * saves can't both pass the overlap / single-active-timer checks.
 */
export async function lockUserTimesheet(tx: DbExecutor, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`timesheet:${userId}`}))`);
}

export async function getTimesheetRow(
  organizationId: string,
  userId: string,
  weekStart: string,
  ex: DbExecutor = db,
): Promise<Timesheet | undefined> {
  const [row] = await ex
    .select()
    .from(timesheets)
    .where(
      and(
        eq(timesheets.organizationId, organizationId),
        eq(timesheets.userId, userId),
        eq(timesheets.weekStartDate, weekStart),
      ),
    )
    .limit(1);
  return row;
}

/** Effective status of a week: the timesheet row's, or `draft` if none exists yet. */
export async function getWeekStatus(
  organizationId: string,
  userId: string,
  weekStart: string,
  ex: DbExecutor = db,
): Promise<TimesheetStatus> {
  return (await getTimesheetRow(organizationId, userId, weekStart, ex))?.status ?? 'draft';
}

/** Create the weekly row as `draft` if missing; return it. */
export async function ensureTimesheet(
  ex: DbExecutor,
  organizationId: string,
  userId: string,
  weekStart: string,
): Promise<Timesheet> {
  await ex
    .insert(timesheets)
    .values({ organizationId, userId, weekStartDate: weekStart })
    .onConflictDoNothing({ target: [timesheets.userId, timesheets.weekStartDate] });
  const row = await getTimesheetRow(organizationId, userId, weekStart, ex);
  if (!row) throw new Error('Failed to create timesheet');
  return row;
}

/**
 * Recompute the denormalized weekly total: finished, non-idle entries only
 * (running timers and away time don't count). No-op if the row doesn't exist.
 */
export async function recomputeTimesheetTotal(
  ex: DbExecutor,
  organizationId: string,
  userId: string,
  weekStart: string,
): Promise<void> {
  await ex
    .update(timesheets)
    .set({
      totalSeconds: sql`(
        select coalesce(sum(te.duration_seconds), 0)::int from ${timeEntries} te
        where te.organization_id = ${organizationId}
          and te.user_id = ${userId}
          and te.week_start_date = ${weekStart}
          and te.is_idle = false
          and not (te.start_time is not null and te.end_time is null)
      )`,
    })
    .where(
      and(
        eq(timesheets.organizationId, organizationId),
        eq(timesheets.userId, userId),
        eq(timesheets.weekStartDate, weekStart),
      ),
    );
}

/** First entry of `userId` overlapping `range` (scans entry_date ±1 day for midnight crossings). */
export async function findOverlappingEntry(
  ex: DbExecutor,
  organizationId: string,
  userId: string,
  entryDate: string,
  range: Interval,
  excludeId?: string,
) {
  const { from, to } = overlapScanDates(entryDate);
  const candidates = await ex
    .select({
      id: timeEntries.id,
      startTime: timeEntries.startTime,
      endTime: timeEntries.endTime,
      entryDate: timeEntries.entryDate,
    })
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.organizationId, organizationId),
        eq(timeEntries.userId, userId),
        between(timeEntries.entryDate, from, to),
        isNotNull(timeEntries.startTime),
      ),
    );
  return findOverlap(range, candidates, { excludeId });
}

export async function getTimeEntryInOrg(
  organizationId: string,
  entryId: string,
  ex: DbExecutor = db,
): Promise<TimeEntry | undefined> {
  const [row] = await ex
    .select()
    .from(timeEntries)
    .where(and(eq(timeEntries.organizationId, organizationId), eq(timeEntries.id, entryId)))
    .limit(1);
  return row;
}

/** The user's running timer row (source 'timer', no end), if any. */
export async function getActiveTimerRow(
  organizationId: string,
  userId: string,
  ex: DbExecutor = db,
): Promise<TimeEntry | undefined> {
  const [row] = await ex
    .select()
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.organizationId, organizationId),
        eq(timeEntries.userId, userId),
        eq(timeEntries.source, 'timer'),
        isNotNull(timeEntries.startTime),
        isNull(timeEntries.endTime),
      ),
    )
    .limit(1);
  return row;
}

// ─── Reads for Route Handlers ───────────────────────────────────────────────

const entryColumns = {
  id: timeEntries.id,
  userId: timeEntries.userId,
  projectId: timeEntries.projectId,
  projectName: projects.name,
  projectColor: projects.color,
  taskId: timeEntries.taskId,
  entryDate: timeEntries.entryDate,
  weekStartDate: timeEntries.weekStartDate,
  startTime: timeEntries.startTime,
  endTime: timeEntries.endTime,
  durationSeconds: timeEntries.durationSeconds,
  description: timeEntries.description,
  isBillable: timeEntries.isBillable,
  isIdle: timeEntries.isIdle,
  source: timeEntries.source,
};

/**
 * Entries for a week or a single day — the actor's own by default. Pass `userId`
 * only after checking `canViewUser(actor, userId)`.
 */
export async function listOwnTimeEntries(
  actor: Actor,
  filter: { weekStart: string } | { date: string },
  userId: string = actor.id,
): Promise<TimeEntryItem[]> {
  const rows = await db
    .select(entryColumns)
    .from(timeEntries)
    .leftJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(
      and(
        eq(timeEntries.organizationId, actor.organizationId),
        eq(timeEntries.userId, userId),
        'weekStart' in filter
          ? eq(timeEntries.weekStartDate, filter.weekStart)
          : eq(timeEntries.entryDate, filter.date),
      ),
    )
    .orderBy(asc(timeEntries.entryDate), asc(timeEntries.startTime), asc(timeEntries.createdAt));
  return rows.map((r) => ({ ...r, startTime: iso(r.startTime), endTime: iso(r.endTime) }));
}

export async function getActiveTimer(actor: Actor): Promise<ActiveTimer | null> {
  const [row] = await db
    .select({
      id: timeEntries.id,
      projectId: timeEntries.projectId,
      projectName: projects.name,
      projectColor: projects.color,
      description: timeEntries.description,
      isBillable: timeEntries.isBillable,
      entryDate: timeEntries.entryDate,
      startTime: timeEntries.startTime,
    })
    .from(timeEntries)
    .leftJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(
      and(
        eq(timeEntries.organizationId, actor.organizationId),
        eq(timeEntries.userId, actor.id),
        eq(timeEntries.source, 'timer'),
        isNotNull(timeEntries.startTime),
        isNull(timeEntries.endTime),
      ),
    )
    .limit(1);
  if (!row?.startTime) return null;
  return { ...row, startTime: row.startTime.toISOString() };
}

/**
 * Weekly summary for `targetUserId` (self, or a user the viewer may see).
 * Returns null if the viewer can't see that user.
 */
export async function getTimesheetSummary(
  viewer: User,
  targetUserId: string,
  weekStart: string,
): Promise<TimesheetSummary | null> {
  if (!(await canViewUser(viewer, targetUserId))) return null;
  const isSelf = viewer.id === targetUserId;
  const [owner] = isSelf
    ? [viewer]
    : await db
        .select()
        .from(users)
        .where(and(eq(users.organizationId, viewer.organizationId), eq(users.id, targetUserId)))
        .limit(1);
  if (!owner) return null;

  const [row, [counts]] = await Promise.all([
    getTimesheetRow(viewer.organizationId, targetUserId, weekStart),
    db
      .select({
        // Running timers have duration 0, so `> 0` also leaves them out.
        entryCount: sql<number>`count(*) filter (where ${timeEntries.isIdle} = false and ${timeEntries.durationSeconds} > 0)::int`,
        idleCount: sql<number>`count(*) filter (where ${timeEntries.isIdle} = true)::int`,
      })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.organizationId, viewer.organizationId),
          eq(timeEntries.userId, targetUserId),
          eq(timeEntries.weekStartDate, weekStart),
        ),
      ),
  ]);

  const status = row?.status ?? 'draft';
  const currentWeek = getWeekStartDateKey(new Date(), owner.timezone);
  const [canEdit, canApprove] = await Promise.all([
    canEditEntriesOf(viewer, targetUserId, status),
    row ? canApproveTimesheet(viewer, targetUserId) : Promise.resolve(false),
  ]);

  return {
    id: row?.id ?? null,
    userId: targetUserId,
    weekStartDate: weekStart,
    status,
    totalSeconds: row?.totalSeconds ?? 0,
    submittedAt: iso(row?.submittedAt ?? null),
    approvedAt: iso(row?.approvedAt ?? null),
    approvedBy: row?.approvedBy ?? null,
    rejectionReason: row?.rejectionReason ?? null,
    entryCount: counts?.entryCount ?? 0,
    idleCount: counts?.idleCount ?? 0,
    weeklyCapacityHours: owner.weeklyCapacityHours || DEFAULT_WEEKLY_CAPACITY_HOURS,
    timezone: owner.timezone,
    permissions: {
      canEdit,
      canSubmit: isSelf && isEditableStatus(status) && weekStart <= currentWeek,
      canApprove,
    },
  };
}

/**
 * Team overview for a week. Manager → direct reports; Admin → every active
 * user in the org (incl. managers, whose timesheets only admins approve).
 */
export async function listTeamTimesheets(
  actor: Actor,
  weekStart: string,
): Promise<TeamTimesheetRow[]> {
  const members = await db
    .select({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      avatarUrl: users.avatarUrl,
      role: users.role,
      weeklyCapacityHours: users.weeklyCapacityHours,
    })
    .from(users)
    .where(
      and(
        eq(users.organizationId, actor.organizationId),
        eq(users.isActive, true),
        actor.role === 'manager' ? eq(users.managerId, actor.id) : undefined,
      ),
    )
    .orderBy(asc(users.fullName), asc(users.email));
  if (members.length === 0) return [];

  const sheets = await db
    .select()
    .from(timesheets)
    .where(
      and(
        eq(timesheets.organizationId, actor.organizationId),
        eq(timesheets.weekStartDate, weekStart),
        inArray(
          timesheets.userId,
          members.map((m) => m.userId),
        ),
      ),
    );
  const byUser = new Map(sheets.map((s) => [s.userId, s]));

  return members.map((m) => {
    const s = byUser.get(m.userId);
    const capacity = m.weeklyCapacityHours || DEFAULT_WEEKLY_CAPACITY_HOURS;
    const totalSeconds = s?.totalSeconds ?? 0;
    return {
      ...m,
      weeklyCapacityHours: capacity,
      timesheetId: s?.id ?? null,
      status: s?.status ?? null,
      totalSeconds,
      submittedAt: iso(s?.submittedAt ?? null),
      approvedAt: iso(s?.approvedAt ?? null),
      rejectionReason: s?.rejectionReason ?? null,
      isOvertime: totalSeconds > capacity * 3600,
      // Mirrors canApproveTimesheet: admin → anyone (incl. self); manager → direct reports.
      canApprove: actor.role === 'admin' || m.userId !== actor.id,
    };
  });
}

/** Count of finished, non-idle, non-zero entries in a week (submit precondition). */
export async function countSubmittableEntries(
  ex: DbExecutor,
  organizationId: string,
  userId: string,
  weekStart: string,
): Promise<number> {
  const [row] = await ex
    .select({ n: sql<number>`count(*)::int` })
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.organizationId, organizationId),
        eq(timeEntries.userId, userId),
        eq(timeEntries.weekStartDate, weekStart),
        eq(timeEntries.isIdle, false),
        sql`${timeEntries.durationSeconds} > 0`,
        sql`not (${timeEntries.startTime} is not null and ${timeEntries.endTime} is null)`,
      ),
    );
  return row?.n ?? 0;
}

/** True if the user has a running timer whose entry belongs to `weekStart`. */
export async function hasRunningTimerInWeek(
  ex: DbExecutor,
  organizationId: string,
  userId: string,
  weekStart: string,
): Promise<boolean> {
  const [row] = await ex
    .select({ id: timeEntries.id })
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.organizationId, organizationId),
        eq(timeEntries.userId, userId),
        eq(timeEntries.weekStartDate, weekStart),
        isNotNull(timeEntries.startTime),
        isNull(timeEntries.endTime),
      ),
    )
    .limit(1);
  return Boolean(row);
}

