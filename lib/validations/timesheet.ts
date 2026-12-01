import { z } from 'zod';

import { isWeekStartKey } from '@/lib/week';

/** Weekly timesheet validation (modules/timesheet.md §6.3). */

export const weekStartSchema = z
  .string()
  .refine(isWeekStartKey, 'Week start must be a Monday (YYYY-MM-DD)');

export const timesheetIdSchema = z.string().uuid();

export const approveTimesheetSchema = z.object({ timesheetId: timesheetIdSchema });
export type ApproveTimesheetInput = z.input<typeof approveTimesheetSchema>;

export const REJECTION_REASONS = [
  'incorrect_hours',
  'missing_project',
  'overlap_issue',
  'insufficient_details',
  'other',
] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

export const REJECTION_REASON_LABELS: Record<RejectionReason, string> = {
  incorrect_hours: 'Incorrect hours',
  missing_project: 'Missing project',
  overlap_issue: 'Overlap issue',
  insufficient_details: 'Insufficient details',
  other: 'Other',
};

/** Human-readable text stored in `timesheets.rejection_reason` ("Incorrect hours — note"). */
export function formatRejectionReason(reason: RejectionReason, note?: string | null): string {
  const label = REJECTION_REASON_LABELS[reason];
  const trimmed = note?.trim();
  return trimmed ? `${label} — ${trimmed}` : label;
}

/** modules/team-timesheet-approvals.md §9. A note is required for "Other". */
export const rejectTimesheetSchema = z
  .object({
    timesheetId: timesheetIdSchema,
    reason: z.enum(REJECTION_REASONS),
    note: z.string().trim().max(300).optional(),
  })
  .refine((d) => d.reason !== 'other' || Boolean(d.note && d.note.length > 0), {
    message: 'Note is required for "Other" reason',
    path: ['note'],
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

// ─── Team approvals (modules/team-timesheet-approvals.md) ───────────────────

export const MAX_BULK_APPROVE = 50;

export const bulkApproveSchema = z.object({
  timesheetIds: z
    .array(timesheetIdSchema)
    .min(1, 'Select at least one timesheet')
    .max(MAX_BULK_APPROVE, `Max ${MAX_BULK_APPROVE} at a time`),
});
export type BulkApproveInput = z.input<typeof bulkApproveSchema>;

export const APPROVAL_QUEUE_STATUSES = ['pending', 'approved', 'rejected', 'all'] as const;
export type ApprovalQueueStatus = (typeof APPROVAL_QUEUE_STATUSES)[number];

export const APPROVALS_PAGE_SIZE = 20;

const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);

/** GET /api/team/timesheet-approvals */
export const approvalsQuerySchema = z.object({
  status: z.enum(APPROVAL_QUEUE_STATUSES).default('pending'),
  weekStart: weekStartSchema.optional(),
  userId: z.string().min(1).max(100).optional(),
  page: pageSchema,
});
export type ApprovalsQuery = z.output<typeof approvalsQuerySchema>;

/** GET /api/team/timesheet-approvals/history */
export const approvalHistoryQuerySchema = z.object({ page: pageSchema });
