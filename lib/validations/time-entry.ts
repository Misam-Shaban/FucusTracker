import { z } from 'zod';

import { MAX_ENTRY_SECONDS } from '@/lib/timesheet';
import { isDateKey } from '@/lib/week';

/**
 * TimeSheet entry validation (modules/timesheet.md §10).
 * Shared by Server Actions (authoritative) and client forms (UX only).
 *
 * `source`, `isIdle`, `userId` and `organizationId` are never accepted from the
 * client: the server sets them (manual form → 'manual', timer → 'timer').
 */

export const dateKeySchema = z.string().refine(isDateKey, 'Use a valid date (YYYY-MM-DD)');
const isoDateTime = z.iso.datetime({ offset: true });

export const timeEntrySchema = z
  .object({
    projectId: z.string().uuid().nullable().default(null),
    taskId: z.string().uuid().nullable().default(null),
    entryDate: dateKeySchema,
    startTime: isoDateTime.nullable().default(null),
    endTime: isoDateTime.nullable().default(null),
    durationSeconds: z.number().int().positive().max(MAX_ENTRY_SECONDS).nullable().default(null),
    description: z.string().trim().max(500).default(''),
    isBillable: z.boolean().default(false),
  })
  .superRefine((d, ctx) => {
    const hasStart = d.startTime !== null;
    const hasEnd = d.endTime !== null;
    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: 'custom',
        path: [hasStart ? 'endTime' : 'startTime'],
        message: 'Provide both start and end time',
      });
      return;
    }
    if (hasStart && hasEnd) {
      const ms = new Date(d.endTime!).getTime() - new Date(d.startTime!).getTime();
      // Exactly 24h means equal wall-clock times (09:00 → 09:00 next day): a
      // zero-length entry typed by mistake, not a day-long one. (DST days are
      // caught in the owner's timezone by validateEntryRange in the action.)
      if (ms <= 0 || ms === MAX_ENTRY_SECONDS * 1000) {
        ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'End time must be after start time' });
      } else if (ms > MAX_ENTRY_SECONDS * 1000) {
        ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'An entry cannot exceed 24 hours' });
      }
      return;
    }
    if (d.durationSeconds === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['durationSeconds'],
        message: 'Either start/end time or duration is required',
      });
    }
  });
export type TimeEntryInput = z.input<typeof timeEntrySchema>;
export type TimeEntryData = z.output<typeof timeEntrySchema>;

export const timeEntryIdSchema = z.string().uuid();

/** GET /api/time-entries — exactly one of weekStart / date. */
export const listTimeEntriesQuerySchema = z
  .object({
    weekStart: dateKeySchema.optional(),
    date: dateKeySchema.optional(),
    userId: z.string().min(1).max(100).optional(),
  })
  .refine((q) => Boolean(q.weekStart) !== Boolean(q.date), {
    message: 'Pass exactly one of weekStart or date',
  });

// ─── Timer ──────────────────────────────────────────────────────────────────

export const startTimerSchema = z.object({
  projectId: z.string().uuid(),
  taskId: z.string().uuid().nullable().default(null),
  description: z.string().trim().max(500).default(''),
  /** Omitted → the project's billable default. */
  isBillable: z.boolean().optional(),
});
export type StartTimerInput = z.input<typeof startTimerSchema>;

/**
 * What to do when the timer ran < 60s:
 * `ask` (default) → don't stop, return `too_short` so the UI can prompt;
 * `keep` → save anyway; `discard` → delete the running entry.
 */
export const stopTimerSchema = z.object({
  short: z.enum(['ask', 'keep', 'discard']).default('ask'),
});
export type StopTimerInput = z.input<typeof stopTimerSchema>;
