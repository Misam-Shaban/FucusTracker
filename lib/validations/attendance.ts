import { z } from 'zod';

import { isMonthKey } from '@/lib/attendance';
import type { AttendanceStatus, AwayReason } from '@/lib/db/schema';
import { dateKeySchema } from '@/lib/validations/time-entry';

/** Attendance validation (modules/attendance.md §10). Shared by actions, routes and forms. */

const isoDateTime = z.iso.datetime({ offset: true });
const userIdSchema = z.string().min(1).max(100);

export const monthKeySchema = z.string().refine(isMonthKey, 'Use a valid month (YYYY-MM)');

// Value lists are restated here (type-checked against the schema) so client
// components can import them without pulling drizzle into the browser bundle.
export const AWAY_REASON_VALUES = ['break', 'meeting', 'personal', 'other'] as const satisfies readonly AwayReason[];

export const AWAY_REASON_LABELS: Record<AwayReason, string> = {
  break: 'Break',
  meeting: 'Meeting',
  personal: 'Personal',
  other: 'Other',
};

/** Longest manual away entry. */
export const MAX_AWAY_SECONDS = 12 * 3600;

export const awayEntrySchema = z
  .object({
    /** Omitted → the signed-in user. Others: Manager (team) / Admin. */
    userId: userIdSchema.optional(),
    entryDate: dateKeySchema,
    startTime: isoDateTime,
    endTime: isoDateTime,
    reason: z.enum(AWAY_REASON_VALUES),
    notes: z.string().trim().max(200).optional(),
  })
  .superRefine((d, ctx) => {
    const ms = new Date(d.endTime).getTime() - new Date(d.startTime).getTime();
    if (ms <= 0) {
      ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'End must be after start' });
    } else if (ms > MAX_AWAY_SECONDS * 1000) {
      ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'Away time cannot exceed 12 hours' });
    }
  });
export type AwayEntryInput = z.input<typeof awayEntrySchema>;

export const awayEntryIdSchema = z.string().uuid();

export const holidaySchema = z.object({
  name: z.string().trim().min(2).max(80),
  date: dateKeySchema,
  isRecurringYearly: z.boolean().default(false),
});
export type HolidayInput = z.input<typeof holidaySchema>;

export const holidayIdSchema = z.string().uuid();

/** Statuses a manager may set by hand (`weekend` is computed, never stored by a correction). */
export const CORRECTABLE_STATUSES = [
  'present',
  'late',
  'absent',
  'half_day',
  'holiday',
] as const satisfies readonly AttendanceStatus[];

/**
 * Correction keyed by (userId, date) so a computed-absent day (no row yet) can
 * be corrected too.
 */
export const attendanceCorrectionSchema = z
  .object({
    userId: userIdSchema,
    date: dateKeySchema,
    clockInAt: isoDateTime.nullable(),
    clockOutAt: isoDateTime.nullable(),
    status: z.enum(CORRECTABLE_STATUSES),
    notes: z.string().trim().max(300).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.clockOutAt && !d.clockInAt) {
      ctx.addIssue({ code: 'custom', path: ['clockInAt'], message: 'Clock-in is required with a clock-out' });
    }
    if (d.clockInAt && d.clockOutAt && new Date(d.clockOutAt) <= new Date(d.clockInAt)) {
      ctx.addIssue({ code: 'custom', path: ['clockOutAt'], message: 'Clock-out must be after clock-in' });
    }
    if (d.status === 'absent' && d.clockInAt) {
      ctx.addIssue({ code: 'custom', path: ['status'], message: 'An absent day cannot have a clock-in' });
    }
  });
export type AttendanceCorrectionInput = z.input<typeof attendanceCorrectionSchema>;

// ─── Route query params ─────────────────────────────────────────────────────

export const calendarQuerySchema = z.object({
  month: monthKeySchema,
  userId: userIdSchema.optional(),
});

/** Max span of an away-time range query. */
export const MAX_AWAY_RANGE_DAYS = 62;

/** Either `date`, or `from` + `to` (inclusive). */
export const awayQuerySchema = z
  .object({
    date: dateKeySchema.optional(),
    from: dateKeySchema.optional(),
    to: dateKeySchema.optional(),
    userId: userIdSchema.optional(),
  })
  .superRefine((q, ctx) => {
    const hasRange = Boolean(q.from || q.to);
    if (Boolean(q.date) === hasRange) {
      ctx.addIssue({ code: 'custom', message: 'Pass either date, or from and to' });
      return;
    }
    if (hasRange) {
      if (!q.from || !q.to) {
        ctx.addIssue({ code: 'custom', message: 'Pass both from and to' });
      } else if (q.from > q.to) {
        ctx.addIssue({ code: 'custom', path: ['to'], message: '`to` must be on or after `from`' });
      } else {
        const days = (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 + 1;
        if (days > MAX_AWAY_RANGE_DAYS) {
          ctx.addIssue({ code: 'custom', message: `Range cannot exceed ${MAX_AWAY_RANGE_DAYS} days` });
        }
      }
    }
  });

export const holidaysQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const finalizeDaySchema = z.object({
  /** User-local date to finalize. Omitted → yesterday in the org timezone. */
  date: dateKeySchema.optional(),
});
export type FinalizeDayInput = z.input<typeof finalizeDaySchema>;
