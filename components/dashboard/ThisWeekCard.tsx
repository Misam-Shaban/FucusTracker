import { formatDuration } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { EmployeeDashboardData } from '@/types/dashboard';

/** Total + billable this week vs capacity (progress bar; amber past 100%). */
export function ThisWeekCard({ week }: { week: EmployeeDashboardData['week'] }) {
  const capacitySeconds = week.capacityHours * 3600;
  const pct = capacitySeconds > 0 ? (week.totalSeconds / capacitySeconds) * 100 : 0;
  const over = pct > 100;
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-2xl font-semibold tabular-nums">{formatDuration(week.totalSeconds)}</p>
        <p className="text-sm text-muted-foreground">of {week.capacityHours}h</p>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Hours this week vs capacity"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(Math.min(pct, 100))}
      >
        <div
          className={cn('h-full rounded-full transition-all', over ? 'bg-amber-500' : 'bg-primary')}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Billable</dt>
          <dd className="tabular-nums">{formatDuration(week.billableSeconds)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Entries</dt>
          <dd className="tabular-nums">{week.entryCount}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Capacity</dt>
          <dd className={cn('tabular-nums', over && 'text-amber-600 dark:text-amber-400')}>
            {Math.round(pct)}%
          </dd>
        </div>
      </dl>
      {week.totalSeconds === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nothing logged yet this week — start a timer or add a manual entry to get going.
        </p>
      ) : null}
    </div>
  );
}
