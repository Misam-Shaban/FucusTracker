'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type {
  AdminDashboardData,
  EmployeeDashboardData,
  ManagerDashboardData,
} from '@/types/dashboard';

/** Dashboard data (modules/dashboard.md §5): one call per role, polled every 60s. */

// staleTime = poll interval: remounting the page or refocusing the tab within a
// minute reuses cached data instead of re-running the (multi-query) aggregate.
const POLL = { refetchInterval: 60_000, refetchOnWindowFocus: true, staleTime: 60_000 } as const;

export function useEmployeeDashboard(enabled = true) {
  return useQuery({
    queryKey: qk.dashboard.employee(),
    queryFn: () => fetchData<EmployeeDashboardData>('/api/dashboard/employee'),
    enabled,
    ...POLL,
  });
}

export function useManagerDashboard(enabled = true) {
  return useQuery({
    queryKey: qk.dashboard.manager(),
    queryFn: () => fetchData<ManagerDashboardData>('/api/dashboard/manager'),
    enabled,
    ...POLL,
  });
}

export function useAdminDashboard(enabled = true) {
  return useQuery({
    queryKey: qk.dashboard.admin(),
    queryFn: () => fetchData<AdminDashboardData>('/api/dashboard/admin'),
    enabled,
    ...POLL,
  });
}
