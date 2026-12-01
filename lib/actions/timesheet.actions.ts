'use server';

import { and, eq, inArray, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { runAction } from '@/lib/actions/result';
import { db, type DbExecutor } from '@/lib/db';
import {
  auditLogs,
  timesheets,
  users,
  type Timesheet,
  type TimesheetStatus,
  type User,
} from '@/lib/db/schema';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/lib/errors';
import { createNotification, createNotifications } from '@/lib/notifications';
import { canApproveTimesheet, getCurrentUser } from '@/lib/permissions';
import {
  countSubmittableEntries,
  ensureTimesheet,
  hasRunningTimerInWeek,
  lockUserTimesheet,
  recomputeTimesheetTotal,
} from '@/lib/queries/timesheet.queries';
import { formatDuration } from '@/lib/time';
import { EDITABLE_STATUSES } from '@/lib/timesheet';
import {
  approveTimesheetSchema,
  bulkApproveSchema,
  formatRejectionReason,
  rejectTimesheetSchema,
  unlockTimesheetSchema,
  weekStartSchema,
  type ApproveTimesheetInput,
  type BulkApproveInput,
  type RejectTimesheetInput,
  type UnlockTimesheetInput,
} from '@/lib/validations/timesheet';
import { getWeekStartDateKey } from '@/lib/week';
import type { ActionResult } from '@/types';

/** Weekly timesheet lifecycle (modules/timesheet.md §6.3, §8.3–8.5). */

export type TimesheetMutationResult = {
  id: string;
  userId: string;
  weekStarts: string[];
  status: TimesheetStatus;
};

const ownLink = (weekStart: string) => `/track/timesheet?week=${weekStart}`;
const approvalsLink = (weekStart: string) => `/team/timesheet-approvals?week=${weekStart}`;

function revalidateTimesheetPages() {
  revalidatePath('/track/timesheet', 'layout');
  revalidatePath('/team', 'layout');
}

function result(ts: Timesheet, status: TimesheetStatus): TimesheetMutationResult {
  return { id: ts.id, userId: ts.userId, weekStarts: [ts.weekStartDate], status };
}

/** Who approves `owner`: their active manager, else every active admin (except the owner). */
async function approverIds(ex: DbExecutor, owner: User): Promise<string[]> {
  if (owner.managerId) {
    const [manager] = await ex
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.organizationId, owner.organizationId),
          eq(users.id, owner.managerId),
          eq(users.isActive, true),
        ),
      )
      .limit(1);
    if (manager) return [manager.id];
  }
  const admins = await ex
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.organizationId, owner.organizationId),
        eq(users.role, 'admin'),
        eq(users.isActive, true),
        ne(users.id, owner.id),
      ),
    );
  return admins.map((a) => a.id);
}

/** Timesheet by id in the actor's org, after the approve/reject/unlock permission check. */
async function loadForReview(actor: User, timesheetId: string): Promise<Timesheet> {
  const [ts] = await db
    .select()
    .from(timesheets)
    .where(and(eq(timesheets.organizationId, actor.organizationId), eq(timesheets.id, timesheetId)))
    .limit(1);
  if (!ts) throw new NotFoundError('Timesheet not found');
  if (!(await canApproveTimesheet(actor, ts.userId))) {
    throw new ForbiddenError(
      ts.userId === actor.id
        ? 'Your own timesheet must be reviewed by an admin'
        : 'You can only review timesheets of your team',
    );
  }
  return ts;
}

/**
 * Status-guarded update: only applies if the row is still in one of `from`
 * (so double-clicks / two tabs get a clean 409 instead of a double transition).
 */
async function transition(
  ex: DbExecutor,
  ts: Timesheet,
  from: readonly TimesheetStatus[],
  set: Partial<typeof timesheets.$inferInsert>,
): Promise<void> {
  const updated = await ex
    .update(timesheets)
    .set(set)
    .where(
      and(
        eq(timesheets.organizationId, ts.organizationId),
        eq(timesheets.id, ts.id),
        inArray(timesheets.status, [...from]),
      ),
    )
    .returning({ id: timesheets.id });
  if (updated.length === 0) throw new ConflictError('Timesheet status changed — refresh and retry');
}

function assertStatus(ts: Timesheet, allowed: readonly TimesheetStatus[]): void {
  if (allowed.includes(ts.status)) return;
  throw new ConflictError(`Timesheet is already ${ts.status}`);
}

// ─── Actions ────────────────────────────────────────────────────────────────

/** Submit the signed-in user's week for approval (draft/rejected → submitted). */
export async function submitTimesheet(
  weekStart: string,
): Promise<ActionResult<TimesheetMutationResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const week = weekStartSchema.parse(weekStart);
    if (week > getWeekStartDateKey(new Date(), actor.timezone)) {
      throw new BadRequestError('You cannot submit a future week');
    }

    const { ts, totalSeconds } = await db.transaction(async (tx) => {
      await lockUserTimesheet(tx, actor.id);
      const ts = await ensureTimesheet(tx, actor.organizationId, actor.id, week);
      assertStatus(ts, EDITABLE_STATUSES);
      if (await hasRunningTimerInWeek(tx, actor.organizationId, actor.id, week)) {
        throw new BadRequestError('Stop the running timer before submitting this week');
      }
      if ((await countSubmittableEntries(tx, actor.organizationId, actor.id, week)) === 0) {
        throw new BadRequestError('Add at least one time entry before submitting');
      }
      await recomputeTimesheetTotal(tx, actor.organizationId, actor.id, week);
      const [fresh] = await tx
        .select({ totalSeconds: timesheets.totalSeconds })
        .from(timesheets)
        .where(eq(timesheets.id, ts.id));
      await transition(tx, ts, EDITABLE_STATUSES, {
        status: 'submitted',
        submittedAt: new Date(),
        rejectionReason: null,
      });
      const totalSeconds = fresh?.totalSeconds ?? 0;
      await createNotifications(
        {
          organizationId: actor.organizationId,
          actorId: actor.id,
          type: 'timesheet_submitted',
          title: `${actor.fullName ?? actor.email} submitted their timesheet`,
          body: `Week of ${week} · ${formatDuration(totalSeconds)}`,
          link: approvalsLink(week),
          metadata: { timesheetId: ts.id, weekStart: week, userId: actor.id },
        },
        await approverIds(tx, actor),
        tx,
      );
      return { ts, totalSeconds };
    });

    revalidateTimesheetPages();
    return { ...result(ts, 'submitted'), totalSeconds };
  });
}

/** submitted → approved + audit + notify, inside `tx`. Caller has done the permission check. */
async function approveInTx(tx: DbExecutor, actor: User, ts: Timesheet): Promise<void> {
  await transition(tx, ts, ['submitted'], {
    status: 'approved',
    approvedBy: actor.id,
    approvedAt: new Date(),
  });
  await tx.insert(auditLogs).values({
    organizationId: actor.organizationId,
    actorId: actor.id,
    action: 'timesheet.approve',
    targetType: 'timesheet',
    targetId: ts.id,
    metadata: { userId: ts.userId, weekStart: ts.weekStartDate },
  });
  if (ts.userId !== actor.id) {
    await createNotification(
      {
        organizationId: actor.organizationId,
        recipientId: ts.userId,
        actorId: actor.id,
        type: 'timesheet_approved',
        title: 'Your timesheet was approved',
        body: `Week of ${ts.weekStartDate}`,
        link: ownLink(ts.weekStartDate),
        metadata: { timesheetId: ts.id, weekStart: ts.weekStartDate },
      },
      tx,
    );
  }
}

/** submitted → approved. Managers: direct reports only; own timesheet needs an admin. */
export async function approveTimesheet(
  input: ApproveTimesheetInput,
): Promise<ActionResult<TimesheetMutationResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const { timesheetId } = approveTimesheetSchema.parse(input);
    const ts = await loadForReview(actor, timesheetId);
    assertStatus(ts, ['submitted']);

    await db.transaction((tx) => approveInTx(tx, actor, ts));

    revalidateTimesheetPages();
    return result(ts, 'approved');
  });
}

export type BulkApproveResult = {
  approved: string[];
  failed: { id: string; reason: string }[];
  /** Weeks touched by the approved timesheets (for cache invalidation). */
  weekStarts: string[];
};

/**
 * Approve up to 50 submitted timesheets (modules/team-timesheet-approvals.md §7).
 * Each item is permission/status-checked and approved in its own transaction,
 * so one bad item never blocks the rest: partial success is the normal outcome.
 */
export async function bulkApproveTimesheets(
  input: BulkApproveInput,
): Promise<ActionResult<BulkApproveResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    if (actor.role === 'employee') throw new ForbiddenError();
    const parsed = bulkApproveSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid timesheet IDs');
    }
    const ids = [...new Set(parsed.data.timesheetIds)];

    const rows = await db
      .select()
      .from(timesheets)
      .where(and(eq(timesheets.organizationId, actor.organizationId), inArray(timesheets.id, ids)));
    const byId = new Map(rows.map((r) => [r.id, r]));

    const allowedByUser = new Map<string, boolean>();
    for (const userId of new Set(rows.map((r) => r.userId))) {
      allowedByUser.set(userId, await canApproveTimesheet(actor, userId));
    }

    const out: BulkApproveResult = { approved: [], failed: [], weekStarts: [] };
    for (const id of ids) {
      const ts = byId.get(id);
      if (!ts) {
        out.failed.push({ id, reason: 'Timesheet not found' });
        continue;
      }
      if (!allowedByUser.get(ts.userId)) {
        out.failed.push({
          id,
          reason:
            ts.userId === actor.id
              ? 'Your own timesheet must be reviewed by an admin'
              : 'You can only review timesheets of your team',
        });
        continue;
      }
      if (ts.status !== 'submitted') {
        out.failed.push({ id, reason: `Already ${ts.status}` });
        continue;
      }
      try {
        await db.transaction((tx) => approveInTx(tx, actor, ts));
        out.approved.push(id);
        if (!out.weekStarts.includes(ts.weekStartDate)) out.weekStarts.push(ts.weekStartDate);
      } catch (error) {
        if (!(error instanceof ConflictError)) console.error(error);
        out.failed.push({
          id,
          reason: error instanceof ConflictError ? error.message : 'Could not approve',
        });
      }
    }

    if (out.approved.length > 0) revalidateTimesheetPages();
    return out;
  });
}

/** submitted → rejected (reason required). The owner can edit and resubmit. */
export async function rejectTimesheet(
  input: RejectTimesheetInput,
): Promise<ActionResult<TimesheetMutationResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const parsed = rejectTimesheetSchema.parse(input);
    const reason = formatRejectionReason(parsed.reason, parsed.note);
    const ts = await loadForReview(actor, parsed.timesheetId);
    assertStatus(ts, ['submitted']);

    await db.transaction(async (tx) => {
      await transition(tx, ts, ['submitted'], {
        status: 'rejected',
        rejectionReason: reason,
        approvedBy: null,
        approvedAt: null,
      });
      await tx.insert(auditLogs).values({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'timesheet.reject',
        targetType: 'timesheet',
        targetId: ts.id,
        metadata: {
          userId: ts.userId,
          weekStart: ts.weekStartDate,
          reason,
          reasonCode: parsed.reason,
        },
      });
      if (ts.userId !== actor.id) {
        await createNotification(
          {
            organizationId: actor.organizationId,
            recipientId: ts.userId,
            actorId: actor.id,
            type: 'timesheet_rejected',
            title: 'Your timesheet was rejected',
            body: reason,
            link: ownLink(ts.weekStartDate),
            metadata: { timesheetId: ts.id, weekStart: ts.weekStartDate },
          },
          tx,
        );
      }
    });

    revalidateTimesheetPages();
    return result(ts, 'rejected');
  });
}

/** submitted/approved → draft. Audited. */
export async function unlockTimesheet(
  input: UnlockTimesheetInput,
): Promise<ActionResult<TimesheetMutationResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const { timesheetId, reason } = unlockTimesheetSchema.parse(input);
    const ts = await loadForReview(actor, timesheetId);
    const from = ['submitted', 'approved'] as const;
    assertStatus(ts, from);

    await db.transaction(async (tx) => {
      await transition(tx, ts, from, {
        status: 'draft',
        submittedAt: null,
        approvedAt: null,
        approvedBy: null,
      });
      await tx.insert(auditLogs).values({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'timesheet.unlock',
        targetType: 'timesheet',
        targetId: ts.id,
        metadata: {
          userId: ts.userId,
          weekStart: ts.weekStartDate,
          fromStatus: ts.status,
          ...(reason ? { reason } : {}),
        },
      });
      if (ts.userId !== actor.id) {
        await createNotification(
          {
            organizationId: actor.organizationId,
            recipientId: ts.userId,
            actorId: actor.id,
            type: 'timesheet_unlocked',
            title: 'Your timesheet was unlocked for editing',
            body: reason ?? `Week of ${ts.weekStartDate}`,
            link: ownLink(ts.weekStartDate),
            metadata: { timesheetId: ts.id, weekStart: ts.weekStartDate },
          },
          tx,
        );
      }
    });

    revalidateTimesheetPages();
    return result(ts, 'draft');
  });
}
