'use client';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { DATE_TIME_FULL_FORMAT } from '@/lib/time';
import { cn } from '@/lib/utils';
import { formatIsoInTZ } from '@/lib/week';
import type { NotificationItem } from '@/types/notifications';

import { NOTIFICATION_ICON_STYLES, notificationIcon, timeAgo } from './notification-format';

/** One notification: type icon, title, body, relative time, unread dot. Presentational. */
export function NotificationRow({
  notification: n,
  compact = false,
}: {
  notification: NotificationItem;
  compact?: boolean;
}) {
  const timeZone = useUserTimeZone();
  const Icon = notificationIcon(n.type);
  return (
    <div className="flex w-full min-w-0 items-start gap-3">
      <Icon
        className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground', NOTIFICATION_ICON_STYLES[n.type])}
        aria-hidden
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className={cn('text-sm leading-snug', !n.isRead && 'font-medium')}>{n.title}</p>
        {n.body ? (
          <p className={cn('text-xs text-muted-foreground', compact && 'line-clamp-2')}>{n.body}</p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          <time dateTime={n.createdAt} title={formatIsoInTZ(n.createdAt, timeZone, DATE_TIME_FULL_FORMAT)}>
            {timeAgo(n.createdAt)}
          </time>
        </p>
      </div>
      {n.isRead ? null : (
        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />
      )}
    </div>
  );
}
