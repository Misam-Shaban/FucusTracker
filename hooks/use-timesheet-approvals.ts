'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { ApprovalQueueStatus } from '@/lib/validations/timesheet';
import type {
  ApprovalHistoryItem,
  ApprovalQueueItem,
  Paginated,
  TimeEntryItem,
  TimesheetSummary,
} from '@/types/timesheet';

/** Team → TimeSheet Approvals server state (modules/team-timesheet-approvals.md). */

/** Poll interval for the queue, so new submissions show up without a reload. */
export const APPROVALS_POLL_MS = 30_000;

export type ApprovalsFilters = {
  status: ApprovalQueueStatus;
  weekStart?: string;
  userId?: string;
  page: number;
};

export function useApprovalQueue(filters: ApprovalsFilters) {
  const params = new URLSearchParams({ status: filters.status, page: String(filters.page) });
  if (filters.weekStart) params.set('weekStart', filters.weekStart);
  if (filters.userId) params.set('userId', filters.userId);
  return useQuery({
    queryKey: qk.timesheetApprovals.list(filters),
    queryFn: () =>
      fetchData<Paginated<ApprovalQueueItem>>(`/api/team/timesheet-approvals?${params}`),
    refetchInterval: APPROVALS_POLL_MS,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
    placeholderData: keepPreviousData,
  });
}

export function useApprovalHistory(page: number, enabled = true) {
  return useQuery({
    queryKey: qk.timesheetApprovals.history(page),
    queryFn: () =>
      fetchData<Paginated<ApprovalHistoryItem>>(
        `/api/team/timesheet-approvals/history?page=${page}`,
      ),
    refetchInterval: APPROVALS_POLL_MS,
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** A team member's weekly summary (incl. the viewer's permissions). */
export function useMemberTimesheet(userId: string, weekStart: string, enabled = true) {
  return useQuery({
    queryKey: qk.teamMemberTimesheet(userId, weekStart),
    queryFn: () =>
      fetchData<TimesheetSummary>(
        `/api/timesheets/${encodeURIComponent(weekStart)}?userId=${encodeURIComponent(userId)}`,
      ),
    enabled,
  });
}

export function useMemberEntries(userId: string, weekStart: string, enabled = true) {
  return useQuery({
    queryKey: qk.teamMemberEntries(userId, weekStart),
    queryFn: () =>
      fetchData<TimeEntryItem[]>(
        `/api/time-entries?weekStart=${encodeURIComponent(weekStart)}&userId=${encodeURIComponent(userId)}`,
      ),
    enabled,
  });
}
