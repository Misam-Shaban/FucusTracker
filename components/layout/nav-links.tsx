'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import type { Role } from '@/lib/db/schema';
import { cn } from '@/lib/utils';

import { getNavGroups, isNavItemActive } from './nav-items';

/** Role-filtered nav list shared by the desktop sidebar and the mobile drawer. */
export function NavLinks({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex-1 space-y-4 overflow-y-auto p-3">
      {getNavGroups(role).map((group, i) => (
        <div key={group.title ?? i}>
          {group.title && (
            <div className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {group.title}
            </div>
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isNavItemActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
                      active
                        ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                        : 'hover:bg-sidebar-accent/60',
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    {item.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
