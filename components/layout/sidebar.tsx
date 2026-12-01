import Link from 'next/link';

import type { Role } from '@/lib/db/schema';

import { NavLinks } from './nav-links';

/** Desktop sidebar (md+). Small screens use `MobileNav` in the header. */
export function Sidebar({ role }: { role: Role }) {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground md:flex">
      <div className="flex h-14 items-center border-b px-4">
        <Link href="/" className="text-base font-semibold tracking-tight">
          FocusTracker
        </Link>
      </div>
      <NavLinks role={role} />
    </aside>
  );
}
