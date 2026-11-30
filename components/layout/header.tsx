import { UserButton } from '@clerk/nextjs';

import { NotificationBell } from './notification-bell';
import { TimerWidget } from './timer-widget';

export function Header() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b bg-background px-4">
      <div className="font-semibold md:hidden">FocusTracker</div>
      <div className="ml-auto flex items-center gap-2">
        <TimerWidget />
        <NotificationBell />
        <UserButton />
      </div>
    </header>
  );
}
