import { UserButton } from '@clerk/nextjs';
import Link from 'next/link';

import type { Role } from '@/lib/db/schema';

import { MobileNav } from './mobile-nav';
import { NotificationBell } from './NotificationBell';
import { ThemeToggle } from './theme-toggle';
import { TimerWidget } from './timer-widget';

export function Header({ role }: { role: Role }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background px-2 sm:px-4">
      <div className="flex items-center gap-1 md:hidden">
        <MobileNav role={role} />
        <Link href="/" className="font-semibold tracking-tight">
          FocusTracker
        </Link>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <TimerWidget />
        <ThemeToggle />
        <NotificationBell />
        <UserButton />
      </div>
    </header>
  );
}
