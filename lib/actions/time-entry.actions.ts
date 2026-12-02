'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { runAction } from '@/lib/actions/result';
import { db } from '@/lib/db';
import { timeEntries, type TimeEntry, type User } from '@/lib/db/schema';
import { BadRequestError, NotFoundError } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import {
  ensureTimesheet,
  getTimeEntryInOrg,
  lockUserTimesheet,
  recomputeTimesheetTotal,
} from '@/lib/queries/timesheet.queries';
import {
  assertNoOverlap,
  assertProjectUsable,
  assertWeekEditable,
} from '@/lib/timesheet-guards';
import { getUserInOrg } from '@/lib/queries/users.queries';
import {
  isRunningEntry,
  resolveEntryTiming,
  validateEntryDate,
  validateEntryRange,
  weekStartForEntryDate,
  type EntryTiming,
} from '@/lib/timesheet';
import {
  timeEntryIdSchema,
  timeEntrySchema,
  type TimeEntryData,
  type TimeEntryInput,
} from '@/lib/validations/time-entry';
import type { ActionResult } from '@/types';

/**
 * Time entry mutations (modules/timesheet.md §8.1, §8.6).
 * Every result carries the affected `weekStarts` so the client can invalidate
 * exactly those TanStack Query keys (qk.timesheet / qk.timeEntries).
 */

export type EntryMutationResult = { id: string; weekStarts: string[] };

function revalidateTimesheetPages() {
  revalidatePath('/track/timesheet', 'layout');
}

function assertDate(data: TimeEntryData, timing: EntryTiming, tz: string) {
  const error =
    validateEntryRange(timing.startTime, timing.endTime, tz) ??
    validateEntryDate(data.entryDate, timing.startTime, tz);
  if (error) throw new BadRequestError(error);
}

async function loadOwner(actor: User, ownerId: string): Promise<User> {
  if (ownerId === actor.id) return actor;
  const owner = await getUserInOrg(actor.organizationId, ownerId);
  if (!owner) throw new NotFoundError('Entry not found');
  return owner;
}

async function loadEntry(actor: User, entryId: string): Promise<TimeEntry> {
  const id = timeEntryIdSchema.safeParse(entryId);
  if (!id.success) throw new NotFoundError('Entry not found');
  const entry = await getTimeEntryInOrg(actor.organizationId, id.data);
  if (!entry) throw new NotFoundError('Entry not found');
  return entry;
}

// ─── Actions ────────────────────────────────────────────────────────────────

/** Manual entry for the signed-in user (source = 'manual'). */
export async function createTimeEntry(
  input: TimeEntryInput,
): Promise<ActionResult<EntryMutationResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const data = timeEntrySchema.parse(input);
    const timing = resolveEntryTiming(data);
    assertDate(data, timing, actor.timezone);
    const weekStart = weekStartForEntryDate(data.entryDate);

    const id = await db.transaction(async (tx) => {
      await lockUserTimesheet(tx, actor.id);
      await assertWeekEditable(tx, actor, actor.id, weekStart);
      await assertProjectUsable(tx, actor, data.projectId, data.taskId);
      await assertNoOverlap(tx, actor, data.entryDate, timing);
      await ensureTimesheet(tx, actor.organizationId, actor.id, weekStart);

      const [row] = await tx
        .insert(timeEntries)
        .values({
          organizationId: actor.organizationId,
          userId: actor.id,
          projectId: data.projectId,
          taskId: data.taskId,
          entryDate: data.entryDate,
          weekStartDate: weekStart,
          ...timing,
          description: data.description,
          isBillable: data.isBillable,
          isIdle: false,
          source: 'manual',
        })
        .returning({ id: timeEntries.id });
      if (!row) throw new Error('Failed to create time entry');
      await recomputeTimesheetTotal(tx, actor.organizationId, actor.id, weekStart);
      return row.id;
    });

    revalidateTimesheetPages();
    return { id, weekStarts: [weekStart] };
  });
}

/** Shared update path for edit + idle conversion. */
async function saveEntry(
  entryId: string,
  input: TimeEntryInput,
  mode: 'update' | 'convert',
): Promise<EntryMutationResult> {
  const actor = await getCurrentUser();
  const entry = await loadEntry(actor, entryId);
  const owner = await loadOwner(actor, entry.userId);
  const data = timeEntrySchema.parse(input);

  if (isRunningEntry(entry)) throw new BadRequestError('Stop the running timer before editing it');
  if (mode === 'convert') {
    if (!entry.isIdle) throw new BadRequestError('Only away (idle) entries can be converted');
    if (!data.projectId) throw new BadRequestError('Choose a project to convert this entry');
  }

  const timing = resolveEntryTiming(data);
  assertDate(data, timing, owner.timezone);
  const oldWeek = entry.weekStartDate;
  const newWeek = weekStartForEntryDate(data.entryDate);

  await db.transaction(async (tx) => {
    await lockUserTimesheet(tx, owner.id);
    await assertWeekEditable(tx, actor, owner.id, oldWeek);
    if (newWeek !== oldWeek) await assertWeekEditable(tx, actor, owner.id, newWeek);
    await assertProjectUsable(tx, owner, data.projectId, data.taskId, entry.projectId);
    await assertNoOverlap(tx, owner, data.entryDate, timing, entry.id);
    await ensureTimesheet(tx, owner.organizationId, owner.id, newWeek);

    await tx
      .update(timeEntries)
      .set({
        projectId: data.projectId,
        taskId: data.taskId,
        entryDate: data.entryDate,
        weekStartDate: newWeek,
        ...timing,
        description: data.description,
        isBillable: data.isBillable,
        ...(mode === 'convert' ? { isIdle: false } : {}),
      })
      .where(and(eq(timeEntries.organizationId, owner.organizationId), eq(timeEntries.id, entry.id)));

    await recomputeTimesheetTotal(tx, owner.organizationId, owner.id, newWeek);
    if (newWeek !== oldWeek) {
      await recomputeTimesheetTotal(tx, owner.organizationId, owner.id, oldWeek);
    }
  });

  revalidateTimesheetPages();
  return { id: entry.id, weekStarts: [...new Set([oldWeek, newWeek])] };
}

/** Edit an entry (own while editable; managers: team, admins: anyone — see permissions). */
export async function updateTimeEntry(
  entryId: string,
  input: TimeEntryInput,
): Promise<ActionResult<EntryMutationResult>> {
  return runAction(() => saveEntry(entryId, input, 'update'));
}

/** Away → work: assign a project (times may be adjusted); the entry starts counting. */
export async function convertIdleEntry(
  entryId: string,
  input: TimeEntryInput,
): Promise<ActionResult<EntryMutationResult>> {
  return runAction(() => saveEntry(entryId, input, 'convert'));
}

/** Hard delete (v1). Works for idle entries and discarding a running timer too. */
export async function deleteTimeEntry(
  entryId: string,
): Promise<ActionResult<EntryMutationResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const entry = await loadEntry(actor, entryId);

    await db.transaction(async (tx) => {
      await lockUserTimesheet(tx, entry.userId);
      await assertWeekEditable(tx, actor, entry.userId, entry.weekStartDate);
      await tx
        .delete(timeEntries)
        .where(and(eq(timeEntries.organizationId, actor.organizationId), eq(timeEntries.id, entry.id)));
      await recomputeTimesheetTotal(tx, actor.organizationId, entry.userId, entry.weekStartDate);
    });

    revalidateTimesheetPages();
    return { id: entry.id, weekStarts: [entry.weekStartDate] };
  });
}
