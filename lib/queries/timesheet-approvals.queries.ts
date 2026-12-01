import 'server-only';

import { and, asc, count, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { db } from '@/lib/db';
import { auditLogs, timeEntries, timesheets, users, type TimesheetStatus } from '@/lib/db/schema';
import type { Actor } from '@/lib/permissions';
import { DEFAULT_WEEKLY_CAPACITY_HOURS } from '@/lib/timesheet';
import { APPROVALS_PAGE_SIZE, type ApprovalsQuery } from '@/lib/validations/timesheet';
import type {
  ApprovalHistoryAction,
  ApprovalHistoryItem,
  ApprovalQueueItem,
  Paginated,
} from '@/types/timesheet';

/**
 * Team → TimeSheet Approvals reads (modules/team-timesheet-approvals.md §5).
 * Role scope: Manager → direct reports (`users.manager_id = me`), Admin → whole org.
 * Deactivated members stay visible so their submitted weeks can still be approved.
 */

const iso = (d: Date | null) => (d ? d.toISOString() : null);

const STATUS_FILTER: Record<ApprovalsQuery['status'], readonly TimesheetStatus[]> = {
  pending: ['submitted'],
  approved: ['approved'],
  rejected: ['rejected'],
  // Drafts are not part of the approval workflow.
  all: ['submitted', 'approved', 'rejected'],
};

/** Manager → users whose manager is the actor; admin → no extra filter. */
function teamScope(actor: Actor, owner: typeof users): SQL | undefined {
  return actor.role === 'admin' ? undefined : eq(owner.managerId, actor.id);
}

export async function listApprovalQueue(
  actor: Actor,
  q: ApprovalsQuery,
): Promise<Paginated<ApprovalQueueItem>> {
  const ownerJoin = and(
    eq(users.id, timesheets.userId),
    eq(users.organizationId, timesheets.organizationId),
  );
  const where = and(
    eq(timesheets.organizationId, actor.organizationId),
    inArray(timesheets.status, [...STATUS_FILTER[q.status]]),
    teamScope(actor, users),
    q.weekStart ? eq(timesheets.weekStartDate, q.weekStart) : undefined,
    q.userId ? eq(timesheets.userId, q.userId) : undefined,
  );
  const entryCount = sql<number>`(
    select count(*)::int from ${timeEntries}
    where ${timeEntries.organizationId} = ${timesheets.organizationId}
      and ${timeEntries.userId} = ${timesheets.userId}
      and ${timeEntries.weekStartDate} = ${timesheets.weekStartDate}
      and ${timeEntries.isIdle} = false
      and ${timeEntries.durationSeconds} > 0
  )`;

  const [totalRow] = await db
    .select({ n: count() })
    .from(timesheets)
    .innerJoin(users, ownerJoin)
    .where(where);
  const total = totalRow?.n ?? 0;

  const rows = await db
    .select({
      timesheetId: timesheets.id,
      userId: timesheets.userId,
      fullName: users.fullName,
      email: users.email,
      avatarUrl: users.avatarUrl,
      isActive: users.isActive,
      weeklyCapacityHours: users.weeklyCapacityHours,
      weekStartDate: timesheets.weekStartDate,
      totalSeconds: timesheets.totalSeconds,
      status: timesheets.status,
      submittedAt: timesheets.submittedAt,
      approvedAt: timesheets.approvedAt,
      rejectionReason: timesheets.rejectionReason,
      entryCount,
    })
    .from(timesheets)
    .innerJoin(users, ownerJoin)
    .where(where)
    .orderBy(
      // Pending: oldest submission first (FIFO). Others: most recently changed first.
      ...(q.status === 'pending'
        ? [asc(timesheets.submittedAt), asc(timesheets.weekStartDate)]
        : [desc(timesheets.updatedAt)]),
      asc(timesheets.id),
    )
    .limit(APPROVALS_PAGE_SIZE)
    .offset((q.page - 1) * APPROVALS_PAGE_SIZE);

  return {
    items: rows.map((r) => {
      const capacity = r.weeklyCapacityHours || DEFAULT_WEEKLY_CAPACITY_HOURS;
      return {
        ...r,
        weeklyCapacityHours: capacity,
        submittedAt: iso(r.submittedAt),
        approvedAt: iso(r.approvedAt),
        hasOvertime: r.totalSeconds > capacity * 3600,
        // Mirrors canApproveTimesheet: only admins approve their own timesheet.
        canApprove: r.userId !== actor.id || actor.role === 'admin',
      };
    }),
    total,
    page: q.page,
    pageSize: APPROVALS_PAGE_SIZE,
  };
}

const HISTORY_ACTIONS: Record<string, ApprovalHistoryAction> = {
  'timesheet.approve': 'approved',
  'timesheet.reject': 'rejected',
  'timesheet.unlock': 'unlocked',
};

/**
 * Past approve / reject / unlock decisions from `audit_logs`, newest first.
 * Manager → decisions on direct reports' timesheets plus the manager's own decisions.
 */
export async function listApprovalHistory(
  actor: Actor,
  page: number,
): Promise<Paginated<ApprovalHistoryItem>> {
  const owner = alias(users, 'owner');
  const reviewer = alias(users, 'reviewer');
  const where = and(
    eq(auditLogs.organizationId, actor.organizationId),
    eq(auditLogs.targetType, 'timesheet'),
    inArray(auditLogs.action, Object.keys(HISTORY_ACTIONS)),
    actor.role === 'admin'
      ? undefined
      : or(eq(owner.managerId, actor.id), eq(auditLogs.actorId, actor.id)),
  );
  const tsJoin = and(
    eq(sql`${timesheets.id}::text`, auditLogs.targetId),
    eq(timesheets.organizationId, auditLogs.organizationId),
  );
  const ownerJoin = and(
    eq(owner.id, timesheets.userId),
    eq(owner.organizationId, timesheets.organizationId),
  );

  const [totalRow] = await db
    .select({ n: count() })
    .from(auditLogs)
    .innerJoin(timesheets, tsJoin)
    .innerJoin(owner, ownerJoin)
    .where(where);

  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      createdAt: auditLogs.createdAt,
      metadata: auditLogs.metadata,
      timesheetId: timesheets.id,
      weekStartDate: timesheets.weekStartDate,
      userId: owner.id,
      fullName: owner.fullName,
      email: owner.email,
      avatarUrl: owner.avatarUrl,
      actorId: auditLogs.actorId,
      actorName: reviewer.fullName,
      actorEmail: reviewer.email,
    })
    .from(auditLogs)
    .innerJoin(timesheets, tsJoin)
    .innerJoin(owner, ownerJoin)
    .leftJoin(
      reviewer,
      and(eq(reviewer.id, auditLogs.actorId), eq(reviewer.organizationId, auditLogs.organizationId)),
    )
    .where(where)
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(APPROVALS_PAGE_SIZE)
    .offset((page - 1) * APPROVALS_PAGE_SIZE);

  return {
    items: rows.map((r) => {
      const reason = r.metadata?.reason;
      return {
        id: r.id,
        action: HISTORY_ACTIONS[r.action] ?? 'approved',
        createdAt: r.createdAt.toISOString(),
        timesheetId: r.timesheetId,
        weekStartDate: r.weekStartDate,
        userId: r.userId,
        fullName: r.fullName,
        email: r.email,
        avatarUrl: r.avatarUrl,
        actorId: r.actorId,
        actorName: r.actorName ?? r.actorEmail,
        reason: typeof reason === 'string' ? reason : null,
      };
    }),
    total: totalRow?.n ?? 0,
    page,
    pageSize: APPROVALS_PAGE_SIZE,
  };
}
