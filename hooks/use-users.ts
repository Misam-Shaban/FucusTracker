'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { UserDetail, UserListItem } from '@/types/team';

/** Role-scoped user list (Admin: all, Manager: direct reports). Disabled for employees. */
export function useUsers(enabled = true) {
  return useQuery({
    queryKey: qk.users(),
    queryFn: () => fetchData<UserListItem[]>('/api/users?status=all'),
    enabled,
  });
}

export function useUserDetail(id: string, enabled = true) {
  return useQuery({
    queryKey: qk.user(id),
    queryFn: () => fetchData<UserDetail>(`/api/users/${encodeURIComponent(id)}`),
    enabled,
  });
}

/** Active users who can be someone's manager. */
export function managerOptions(list: UserListItem[] | undefined): UserListItem[] {
  return (list ?? []).filter((u) => u.isActive && (u.role === 'manager' || u.role === 'admin'));
}

export function displayName(u: { fullName: string | null; email?: string | null }): string {
  return u.fullName || u.email || 'Unnamed user';
}
