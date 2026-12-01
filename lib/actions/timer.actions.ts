'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { runAction } from '@/lib/actions/result';
import { db } from '@/lib/db';
import { timeEntries } from '@/lib/db/schema';
import { BadRequestError, NotFoundError } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import {
  ensureTimesheet,
  getActiveTimerRow,
  lockUserTimesheet,
  recomputeTimesheetTotal,
} from '@/lib/queries/timesheet.queries';
import { secondsBetween } from '@/lib/time';
import { MIN_TIMER_SECONDS, weekStartForEntryDate } from '@/lib/timesheet';
import { assertNoOverlap, assertProjectUsable, assertWeekEditable } from '@/lib/timesheet-guards';
import {
  startTimerSchema,
  stopTimerSchema,
  type StartTimerInput,
  type StopTimerInput,
} from '@/lib/validations/time-entry';
import { todayDateKey } from '@/lib/week';
import type { ActionResult } from '@/types';

/**
 * Timer (modules/timesheet.md §8.2). A running timer is a `source = 'timer'`
 * entry with `end_time IS NULL`; at most one per user (enforced under the
 * per-user advisory lock).
 */

export type StartTimerResult = { id: string; startTime: string; weekStarts: string[] };

export type StopTimerResult =
  | { outcome: 'saved'; id: string; durationSeconds: number; weekStarts: string[] }
  | { outcome: 'discarded'; id: string; weekStarts: string[] }
  /** Ran < 60s and `short: 'ask'` — nothing changed; ask the user to keep or discard. */
  | { outcome: 'too_short'; id: string; durationSeconds: number; weekStarts: string[] };

export async function startTimer(
  input: StartTimerInput,
): Promise<ActionResult<StartTimerResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const data = startTimerSchema.parse(input);

    const result = await db.transaction(async (tx) => {
      await lockUserTimesheet(tx, actor.id);
      if (await getActiveTimerRow(actor.organizationId, actor.id, tx)) {
        throw new BadRequestError('A timer is already running. Stop it first.');
      }

      const now = new Date();
      const entryDate = todayDateKey(actor.timezone, now);
      const weekStart = weekStartForEntryDate(entryDate);
      await assertWeekEditable(tx, actor, actor.id, weekStart);
      const project = await assertProjectUsable(tx, actor, data.projectId, data.taskId);
      // "Now" must not fall inside an existing entry.
      await assertNoOverlap(tx, actor, entryDate, {
        startTime: now,
        endTime: new Date(now.getTime() + 1000),
      });
      await ensureTimesheet(tx, actor.organizationId, actor.id, weekStart);

      const [row] = await tx
        .insert(timeEntries)
        .values({
          organizationId: actor.organizationId,
          userId: actor.id,
          projectId: data.projectId,
          taskId: data.taskId,
          entryDate,
          weekStartDate: weekStart,
          startTime: now,
          endTime: null,
          durationSeconds: 0,
          description: data.description,
          isBillable: data.isBillable ?? project?.isBillableDefault ?? false,
          source: 'timer',
        })
        .returning({ id: timeEntries.id });
      if (!row) throw new Error('Failed to start timer');
      return { id: row.id, startTime: now.toISOString(), weekStarts: [weekStart] };
    });

    revalidatePath('/track/timesheet', 'layout');
    return result;
  });
}

export async function stopTimer(
  input: StopTimerInput = {},
): Promise<ActionResult<StopTimerResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const { short } = stopTimerSchema.parse(input);

    const result = await db.transaction(async (tx): Promise<StopTimerResult> => {
      await lockUserTimesheet(tx, actor.id);
      const active = await getActiveTimerRow(actor.organizationId, actor.id, tx);
      if (!active?.startTime) throw new NotFoundError('No timer is running');

      const weekStarts = [active.weekStartDate];
      const where = and(
        eq(timeEntries.organizationId, actor.organizationId),
        eq(timeEntries.id, active.id),
      );
      const endTime = new Date();
      const durationSeconds = secondsBetween(active.startTime, endTime);

      if (durationSeconds < MIN_TIMER_SECONDS && short !== 'keep') {
        if (short === 'ask') return { outcome: 'too_short', id: active.id, durationSeconds, weekStarts };
        await tx.delete(timeEntries).where(where);
        return { outcome: 'discarded', id: active.id, weekStarts };
      }

      await assertNoOverlap(
        tx,
        actor,
        active.entryDate,
        { startTime: active.startTime, endTime },
        active.id,
      );
      await tx.update(timeEntries).set({ endTime, durationSeconds }).where(where);
      await recomputeTimesheetTotal(tx, actor.organizationId, actor.id, active.weekStartDate);
      return { outcome: 'saved', id: active.id, durationSeconds, weekStarts };
    });

    if (result.outcome !== 'too_short') revalidatePath('/track/timesheet', 'layout');
    return result;
  });
}
