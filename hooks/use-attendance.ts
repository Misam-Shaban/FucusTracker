'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ActionError } from '@/hooks/use-timesheet';
import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { ActionResult } from '@/types';
import type {
  AttendanceCalendar,
  AwayList,
  HolidayItem,
  TodayAttendance,
} from '@/types/attendance';

/** Attendance server state (modules/attendance.md §6–7). */

export function useAttendanceToday() {
  return useQuery({
    queryKey: qk.attendance.today(),
    queryFn: () => fetchData<TodayAttendance>('/api/attendance/today'),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useAttendanceCalendar(month: string, userId?: string) {
  const params = new URLSearchParams({ month });
  if (userId) params.set('userId', userId);
  return useQuery({
    queryKey: qk.attendance.calendar(month, userId ?? ''),
    queryFn: () => fetchData<AttendanceCalendar>(`/api/attendance/calendar?${params}`),
    placeholderData: (prev) => prev,
  });
}

export type AwayFilters = { date?: string; from?: string; to?: string; userId?: string };

export function useAwayEntries(filters: AwayFilters, enabled = true) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
  return useQuery({
    queryKey: qk.attendance.awayTime(filters),
    queryFn: () => fetchData<AwayList>(`/api/attendance/away?${params}`),
    enabled,
  });
}

export function useHolidays(year: number, enabled = true) {
  return useQuery({
    queryKey: qk.attendance.holidays(year),
    queryFn: () => fetchData<HolidayItem[]>(`/api/attendance/holidays?year=${year}`),
    enabled,
  });
}

/** Wrap an attendance Server Action: throws `ActionError` on failure, refreshes all attendance views. */
export function useAttendanceAction<TVars, TData>(
  action: (vars: TVars) => Promise<ActionResult<TData>>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: TVars) => {
      const result = await action(vars);
      if (!result.success) throw new ActionError(result.error, result.code, result.details);
      return result.data;
    },
    onSuccess: () =>
      Promise.all(
        [...qk.attendance.prefixes(), qk.dashboard.all()].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
