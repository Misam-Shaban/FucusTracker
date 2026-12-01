'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { toast } from 'sonner';

import { useMarkNotificationRead } from '@/hooks/use-notifications';
import type { NotificationItem } from '@/types/notifications';

/**
 * Click handler for a notification: marks it read (badge drops immediately via
 * the optimistic update) and navigates to its link, if any.
 */
export function useOpenNotification() {
  const router = useRouter();
  const markRead = useMarkNotificationRead();
  return useCallback(
    (n: Pick<NotificationItem, 'id' | 'isRead' | 'link'>) => {
      if (!n.isRead) {
        markRead.mutate(
          { id: n.id, wasUnread: true },
          {
            onError: (e) =>
              toast.error(e instanceof Error ? e.message : 'Could not update the notification'),
          },
        );
      }
      if (n.link) router.push(n.link);
    },
    [markRead, router],
  );
}
