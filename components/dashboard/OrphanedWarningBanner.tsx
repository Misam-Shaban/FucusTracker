import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import type { DashboardWarning } from '@/types/dashboard';

/** Admin: users whose manager was deactivated and need reassignment. */
export function OrphanedWarningBanner({ warnings }: { warnings: DashboardWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="space-y-2">
      {warnings.map((w) => (
        <div
          key={w.type}
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex items-center gap-2 text-sm">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {w.message}
          </p>
          <Button asChild size="sm" variant="outline">
            <Link href="/team/users">Reassign</Link>
          </Button>
        </div>
      ))}
    </div>
  );
}
