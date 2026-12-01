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

const POLL = { refetchInterval: 60_000, refetchOnWindowFocus: true } as const;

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
