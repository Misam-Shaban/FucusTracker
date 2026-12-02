'use client';

import { CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';

import { NotificationRow } from '@/components/notifications/NotificationRow';
import { useOpenNotification } from '@/components/notifications/use-open-notification';
import { Button } from '@/components/ui/button';
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useMarkAllNotificationsRead, useNotifications } from '@/hooks/use-notifications';

const DROPDOWN_LIMIT = 10;

/** Last 10 notifications + "Mark all as read" + "View all". Fetched only while open. */
export function NotificationDropdown({
  open,
  unread,
  onClose,
}: {
  open: boolean;
  unread: number;
  onClose: () => void;
}) {
  const { data, isLoading, error, refetch } = useNotifications(
    { page: 1, pageSize: DROPDOWN_LIMIT },
    open,
  );
  const markAll = useMarkAllNotificationsRead();
  const openNotification = useOpenNotification();
  const items = data?.items ?? [];

  const onMarkAll = () =>
    markAll.mutate(undefined, {
      onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not mark all as read'),
    });

  return (
    <DropdownMenuContent align="end" className="w-[22rem] max-w-[calc(100vw-2rem)] p-0">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <DropdownMenuLabel className="p-0 text-sm">Notifications</DropdownMenuLabel>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          disabled={unread === 0 || markAll.isPending}
          onClick={onMarkAll}
        >
          <CheckCheck className="size-3.5" />
          Mark all as read
        </Button>
      </div>
      <DropdownMenuSeparator className="m-0" />

      <div className="max-h-[24rem] overflow-y-auto p-1">
        {isLoading ? (
          <div className="space-y-3 p-2" aria-busy>
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="size-4" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="space-y-2 p-3 text-sm">
            <p className="text-destructive">Could not load notifications.</p>
            <Button size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">No notifications yet</p>
        ) : (
          items.map((n) => (
            <DropdownMenuItem
              key={n.id}
              className="cursor-pointer items-start px-2 py-2"
              onSelect={() => {
                openNotification(n);
                onClose();
              }}
            >
              <NotificationRow notification={n} compact />
            </DropdownMenuItem>
          ))
        )}
      </div>

      <DropdownMenuSeparator className="m-0" />
      <DropdownMenuItem asChild className="justify-center rounded-none py-2 text-sm">
        <Link href="/notifications">View all</Link>
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}
