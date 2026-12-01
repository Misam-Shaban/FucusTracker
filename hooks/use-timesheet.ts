'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { ActionResult } from '@/types';
import type { ActiveTimer, TimeEntryItem, TimesheetSummary } from '@/types/timesheet';

/** TimeSheet server state (modules/timesheet.md §7.3). */

export function useTimeEntries(weekStart: string) {
  return useQuery({
    queryKey: qk.timeEntries(weekStart),
    queryFn: () =>
      fetchData<TimeEntryItem[]>(`/api/time-entries?weekStart=${encodeURIComponent(weekStart)}`),
  });
}

export function useTimesheet(weekStart: string) {
  return useQuery({
    queryKey: qk.timesheet(weekStart),
    queryFn: () => fetchData<TimesheetSummary>(`/api/timesheets/${encodeURIComponent(weekStart)}`),
  });
}

/** Polled so a timer started/stopped in another tab shows up here too. */
export function useActiveTimer() {
  return useQuery({
    queryKey: qk.activeTimer(),
    queryFn: () => fetchData<ActiveTimer | null>('/api/timer/active'),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });
}

/** Invalidate everything a time-entry / timesheet mutation can affect for the given weeks. */
export function useInvalidateTimesheet() {
  const queryClient = useQueryClient();
  return useCallback(
    async (weekStarts: readonly string[]) => {
      const keys = [
        qk.activeTimer(),
        qk.projects(),
        ...weekStarts.flatMap((w) => [qk.timesheet(w), qk.timeEntries(w), qk.teamTimesheets(w)]),
      ];
      // Review screens (approvals queue + drawer) are keyed by user, so drop them by prefix.
      const prefixes = [
        qk.timesheetApprovals.all(),
        ['team-timesheet'],
        ['team-member-entries'],
        qk.dashboard.all(),
      ] as const;
      await Promise.all(
        [...keys, ...prefixes].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
    [queryClient],
  );
}

/** Error thrown by `useTimesheetAction` when a Server Action returns `success: false`. */
export class ActionError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ActionError';
  }
}

/**
 * Wrap a TimeSheet Server Action in a mutation: throws `ActionError` on
 * failure and invalidates the weeks named in the result's `weekStarts`.
 */
export function useTimesheetAction<TVars, TData extends { weekStarts: string[] }>(
  action: (vars: TVars) => Promise<ActionResult<TData>>,
) {
  const invalidate = useInvalidateTimesheet();
  return useMutation({
    mutationFn: async (vars: TVars) => {
      const result = await action(vars);
      if (!result.success) throw new ActionError(result.error, result.code, result.details);
      return result.data;
    },
    onSuccess: (data) => invalidate(data.weekStarts),
  });
}
