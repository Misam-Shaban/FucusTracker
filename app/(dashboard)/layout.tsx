import type { ReactNode } from 'react';

import { Header } from '@/components/layout/header';
import { Sidebar } from '@/components/layout/sidebar';
import { TimeZoneProvider } from '@/components/providers/timezone-provider';
import { getCurrentUser } from '@/lib/auth';
import type { Role } from '@/lib/db/schema';
import { DEFAULT_TIME_ZONE } from '@/lib/week';

/**
 * Nav is filtered by the DB role. If the user row can't be loaded yet (webhook
 * lag / deactivated), fall back to the most restrictive nav + default timezone and let the page
 * itself surface the error via `error.tsx` — a throwing layout would bypass it.
 */
async function getLayoutUser(): Promise<{ role: Role; timezone: string }> {
  try {
    const { role, timezone } = await getCurrentUser();
    return { role, timezone };
  } catch {
    return { role: 'employee', timezone: DEFAULT_TIME_ZONE };
  }
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { role, timezone } = await getLayoutUser();
  return (
    <TimeZoneProvider timeZone={timezone}>
      <div className="flex h-screen overflow-hidden">
        <Sidebar role={role} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header role={role} />
          <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
        </div>
      </div>
    </TimeZoneProvider>
  );
}
