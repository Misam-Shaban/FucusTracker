'use client';

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { ActionError } from '@/hooks/use-timesheet';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/actions/notification.actions';
import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { ActionResult } from '@/types';
import type { NotificationCount, NotificationList } from '@/types/notifications';

/** In-app notification center state. Reads are always the caller's own. */

/** Bell badge — polled every 30s and on window focus. */
export function useNotificationCount() {
  return useQuery({
    queryKey: qk.notifications.count(),
    queryFn: () => fetchData<NotificationCount>('/api/notifications/count'),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    // Fresh for a full poll interval so tab-switching doesn't fire extra requests.
    staleTime: 30_000,
  });
}

export type NotificationFilters = { page?: number; pageSize?: number; unreadOnly?: boolean };

export function useNotifications(filters: NotificationFilters, enabled = true) {
  const params = new URLSearchParams();
  if (filters.page) params.set('page', String(filters.page));
  if (filters.pageSize) params.set('pageSize', String(filters.pageSize));
  if (filters.unreadOnly) params.set('unreadOnly', 'true');
  return useQuery({
    queryKey: qk.notifications.list(filters),
    queryFn: () => fetchData<NotificationList>(`/api/notifications?${params}`),
    enabled,
    placeholderData: (prev) => prev,
  });
}

async function unwrap<T>(result: Promise<ActionResult<T>>): Promise<T> {
  const r = await result;
  if (!r.success) throw new ActionError(r.error, r.code, r.details);
  return r.data;
}

type Snapshot = {
  count: NotificationCount | undefined;
  lists: Array<[readonly unknown[], NotificationList | undefined]>;
};

/** Apply an optimistic change to the badge + every cached list; return a rollback snapshot. */
async function optimistic(
  queryClient: QueryClient,
  update: {
    count: (c: NotificationCount) => NotificationCount;
    list: (l: NotificationList) => NotificationList;
  },
): Promise<Snapshot> {
  await queryClient.cancelQueries({ queryKey: qk.notifications.all() });
  const snapshot: Snapshot = {
    count: queryClient.getQueryData<NotificationCount>(qk.notifications.count()),
    lists: queryClient.getQueriesData<NotificationList>({ queryKey: qk.notifications.lists() }),
  };
  queryClient.setQueryData<NotificationCount>(qk.notifications.count(), (c) =>
    c ? update.count(c) : c,
  );
  for (const [key, data] of snapshot.lists) {
    if (data) queryClient.setQueryData(key, update.list(data));
  }
  return snapshot;
}

function rollback(queryClient: QueryClient, snapshot: Snapshot | undefined) {
  if (!snapshot) return;
  queryClient.setQueryData(qk.notifications.count(), snapshot.count);
  for (const [key, data] of snapshot.lists) queryClient.setQueryData(key, data);
}

function refresh(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: qk.notifications.all() }),
    queryClient.invalidateQueries({ queryKey: qk.dashboard.all() }),
  ]);
}

/**
 * Mark one notification read. The badge and lists update immediately
 * (optimistic), then re-sync with the server; rolled back on failure.
 * Pass `wasUnread` so an already-read item doesn't decrement the badge.
 */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; wasUnread: boolean }) =>
      unwrap(markNotificationRead({ id: vars.id })),
    onMutate: ({ id, wasUnread }) =>
      optimistic(queryClient, {
        count: (c) => ({ unread: Math.max(0, c.unread - (wasUnread ? 1 : 0)) }),
        list: (l) => ({
          ...l,
          unreadCount: Math.max(0, l.unreadCount - (wasUnread ? 1 : 0)),
          items: l.items.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
        }),
      }),
    onError: (_e, _v, snapshot) => rollback(queryClient, snapshot),
    onSettled: () => refresh(queryClient),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(markAllNotificationsRead()),
    onMutate: () =>
      optimistic(queryClient, {
        count: () => ({ unread: 0 }),
        list: (l) => ({
          ...l,
          unreadCount: 0,
          items: l.items.map((n) => ({ ...n, isRead: true })),
        }),
      }),
    onError: (_e, _v, snapshot) => rollback(queryClient, snapshot),
    onSettled: () => refresh(queryClient),
  });
}
