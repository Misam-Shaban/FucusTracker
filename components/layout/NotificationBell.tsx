'use client';

import { Bell } from 'lucide-react';
import { useState } from 'react';

import { badgeCount } from '@/components/notifications/notification-format';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useNotificationCount } from '@/hooks/use-notifications';

import { NotificationDropdown } from './NotificationDropdown';

/**
 * Header bell. Polls /api/notifications/count every 30s (and on focus); shows a
 * red badge while there are unread notifications. Opens the recent-10 dropdown.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { data } = useNotificationCount();
  const unread = data?.unread ?? 0;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="relative"
          aria-label={unread > 0 ? `Notifications (${unread} unread)` : 'Notifications'}
        >
          <Bell className="size-5" />
          {unread > 0 ? (
            <span
              className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white"
              aria-hidden
            >
              {badgeCount(unread)}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <NotificationDropdown open={open} unread={unread} onClose={() => setOpen(false)} />
    </DropdownMenu>
  );
}
