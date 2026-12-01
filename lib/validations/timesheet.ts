import { z } from 'zod';

import { isWeekStartKey } from '@/lib/week';

/** Weekly timesheet validation (modules/timesheet.md §6.3). */

export const weekStartSchema = z
  .string()
  .refine(isWeekStartKey, 'Week start must be a Monday (YYYY-MM-DD)');

export const timesheetIdSchema = z.string().uuid();

export const approveTimesheetSchema = z.object({ timesheetId: timesheetIdSchema });
export type ApproveTimesheetInput = z.input<typeof approveTimesheetSchema>;

export const rejectTimesheetSchema = z.object({
  timesheetId: timesheetIdSchema,
  reason: z.string().trim().min(1, 'A rejection reason is required').max(500),
});
export type RejectTimesheetInput = z.input<typeof rejectTimesheetSchema>;

export const unlockTimesheetSchema = z.object({
  timesheetId: timesheetIdSchema,
  reason: z.string().trim().max(500).optional(),
});
export type UnlockTimesheetInput = z.input<typeof unlockTimesheetSchema>;

/** GET /api/timesheets/:weekStart?userId= (manager/admin may view a team member). */
export const timesheetQuerySchema = z.object({
  weekStart: weekStartSchema,
  userId: z.string().min(1).max(100).optional(),
});
