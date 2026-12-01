'use client';

import { CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Pagination } from '@/components/team/Pagination';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMarkAllNotificationsRead, useNotifications } from '@/hooks/use-notifications';
import { cn } from '@/lib/utils';

import { NotificationRow } from './NotificationRow';
import { useOpenNotification } from './use-open-notification';

const PAGE_SIZE = 20;

/** Full notification center: All / Unread, paginated, click → mark read + open link. */
export function NotificationsList() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch, isFetching } = useNotifications({
    page,
    pageSize: PAGE_SIZE,
    unreadOnly,
  });
  const markAll = useMarkAllNotificationsRead();
  const openNotification = useOpenNotification();
  const unread = data?.unreadCount ?? 0;

  const switchTab = (next: boolean) => {
    setUnreadOnly(next);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border p-0.5" role="tablist" aria-label="Filter">
          {[
            { label: 'All', value: false },
            { label: `Unread${unread ? ` (${unread})` : ''}`, value: true },
          ].map((t) => (
            <button
              key={t.label}
              type="button"
              role="tab"
              aria-selected={unreadOnly === t.value}
              className={cn(
                'rounded px-3 py-1 text-sm transition-colors',
                unreadOnly === t.value
                  ? 'bg-secondary font-medium text-secondary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => switchTab(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={unread === 0 || markAll.isPending}
          onClick={() =>
            markAll.mutate(undefined, {
              onSuccess: (r) => toast.success(`Marked ${r.updated} as read`),
              onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not mark all as read'),
            })
          }
        >
          <CheckCheck className="size-4" />
          Mark all read
        </Button>
      </div>

      <Card className={cn('divide-y', isFetching && !isLoading && 'opacity-80')}>
        {isLoading ? (
          Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex gap-3 p-4">
              <Skeleton className="size-4" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            </div>
          ))
        ) : error ? (
          <div className="space-y-2 p-6 text-sm">
            <p className="text-destructive">Could not load notifications.</p>
            <Button size="sm" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : !data || data.items.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {unreadOnly ? 'All caught up — no unread notifications.' : 'No notifications yet.'}
          </p>
        ) : (
          data.items.map((n) => (
            <button
              key={n.id}
              type="button"
              className={cn(
                'block w-full p-4 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none',
                !n.isRead && 'bg-primary/5',
              )}
              onClick={() => openNotification(n)}
            >
              <NotificationRow notification={n} />
            </button>
          ))
        )}
      </Card>

      {data ? (
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={setPage} />
      ) : null}
    </div>
  );
}
