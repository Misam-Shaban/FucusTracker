'use client';

import { Bell } from 'lucide-react';

import { Button } from '@/components/ui/button';

/** Placeholder — wired to /api/notifications in Phase 6 (modules/notifications.md). */
export function NotificationBell() {
  return (
    <Button size="icon" variant="ghost" aria-label="Notifications" disabled>
      <Bell className="size-5" />
    </Button>
  );
}
