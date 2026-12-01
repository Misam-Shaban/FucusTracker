'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { filterParams, type ReportUrlState } from '@/hooks/use-report-url-state';
import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { TimeByDayReport, TimeDetailsReport, TimeSummaryReport } from '@/types/reports';

/** Data hooks for Reports → Time. Only the active tab's query is enabled. */

function filterKey(s: ReportUrlState) {
  return {
    from: s.from,
    to: s.to,
    projects: s.projects,
    users: s.users,
    billable: s.billable,
    includeIdle: s.includeIdle,
  };
}

export function useTimeSummary(s: ReportUrlState, enabled: boolean) {
  const params = filterParams(s);
  params.set('groupBy', s.groupBy);
  return useQuery({
    queryKey: qk.reports.timeSummary({ ...filterKey(s), groupBy: s.groupBy }),
    queryFn: () => fetchData<TimeSummaryReport>(`/api/reports/time/summary?${params}`),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useTimeDetails(s: ReportUrlState, enabled: boolean) {
  const params = filterParams(s);
  params.set('page', String(s.page));
  params.set('sort', s.sort);
  params.set('dir', s.dir);
  if (s.search) params.set('search', s.search);
  return useQuery({
    queryKey: qk.reports.timeDetails({
      ...filterKey(s),
      page: s.page,
      sort: s.sort,
      dir: s.dir,
      search: s.search,
    }),
    queryFn: () => fetchData<TimeDetailsReport>(`/api/reports/time/details?${params}`),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useTimeByDay(s: ReportUrlState, enabled: boolean) {
  const params = filterParams(s);
  return useQuery({
    queryKey: qk.reports.timeByDay(filterKey(s)),
    queryFn: () => fetchData<TimeByDayReport>(`/api/reports/time/by-day?${params}`),
    enabled,
    placeholderData: keepPreviousData,
  });
}
