'use client';

import Link from 'next/link';

import { NotificationRow } from '@/components/notifications/NotificationRow';
import { useOpenNotification } from '@/components/notifications/use-open-notification';
import type { NotificationsPreview as Preview } from '@/types/dashboard';

import { EmptyHint } from './DashboardCard';

/** Last 3 unread; click → mark read + open. */
export function NotificationsPreview({ preview }: { preview: Preview }) {
  const open = useOpenNotification();
  if (preview.items.length === 0) return <EmptyHint>All caught up.</EmptyHint>;
  return (
    <div className="space-y-1">
      {preview.items.map((n) => (
        <button
          key={n.id}
          type="button"
          className="block w-full rounded-md p-2 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
          onClick={() => open(n)}
        >
          <NotificationRow notification={n} compact />
        </button>
      ))}
      {preview.unreadCount > preview.items.length ? (
        <p className="px-2 pt-1 text-xs text-muted-foreground">
          +{preview.unreadCount - preview.items.length} more unread
        </p>
      ) : null}
    </div>
  );
}

export function NotificationsPreviewAction() {
  return (
    <Link href="/notifications" className="text-xs text-muted-foreground hover:text-foreground">
      View all
    </Link>
  );
}
