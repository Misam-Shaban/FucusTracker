import type { Role, TimeEntrySource, TimesheetStatus } from '@/lib/db/schema';

/** JSON shapes returned by the TimeSheet Route Handlers (timestamps as ISO strings). */

export type TimeEntryItem = {
  id: string;
  userId: string;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  taskId: string | null;
  entryDate: string;
  weekStartDate: string;
  startTime: string | null;
  endTime: string | null;
  durationSeconds: number;
  description: string;
  isBillable: boolean;
  isIdle: boolean;
  source: TimeEntrySource;
};

export type ActiveTimer = {
  id: string;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  description: string;
  isBillable: boolean;
  entryDate: string;
  startTime: string;
};

export type TimesheetSummary = {
  /** null until the first entry creates the weekly row. */
  id: string | null;
  userId: string;
  weekStartDate: string;
  status: TimesheetStatus;
  totalSeconds: number;
  submittedAt: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  rejectionReason: string | null;
  /** Non-idle, finished entries with duration > 0. */
  entryCount: number;
  idleCount: number;
  weeklyCapacityHours: number;
  timezone: string;
  /** What the viewer may do — computed server-side. */
  permissions: { canEdit: boolean; canSubmit: boolean; canApprove: boolean };
};

export type TeamTimesheetRow = {
  userId: string;
  fullName: string | null;
  email: string;
  avatarUrl: string | null;
  role: Role;
  timesheetId: string | null;
  /** null = no timesheet row yet (nothing logged). */
  status: TimesheetStatus | null;
  totalSeconds: number;
  submittedAt: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  weeklyCapacityHours: number;
  isOvertime: boolean;
  canApprove: boolean;
};

// ─── Team → TimeSheet Approvals (modules/team-timesheet-approvals.md §5) ────

export type Paginated<T> = { items: T[]; total: number; page: number; pageSize: number };

export type ApprovalQueueItem = {
  timesheetId: string;
  userId: string;
  fullName: string | null;
  email: string;
  avatarUrl: string | null;
  isActive: boolean;
  weekStartDate: string;
  totalSeconds: number;
  entryCount: number;
  status: TimesheetStatus;
  submittedAt: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  weeklyCapacityHours: number;
  hasOvertime: boolean;
  /** False for a manager's own timesheet (admin approval required). */
  canApprove: boolean;
};

export type ApprovalHistoryAction = 'approved' | 'rejected' | 'unlocked';

export type ApprovalHistoryItem = {
  id: string;
  action: ApprovalHistoryAction;
  createdAt: string;
  timesheetId: string;
  weekStartDate: string;
  userId: string;
  fullName: string | null;
  email: string;
  avatarUrl: string | null;
  actorId: string;
  actorName: string | null;
  reason: string | null;
};
