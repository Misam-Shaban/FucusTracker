import { AlertTriangle } from 'lucide-react';

import { TableCell, TableRow } from '@/components/ui/table';
import { formatDuration, formatHoursMinutes } from '@/lib/time';
import { DAILY_OVERTIME_SECONDS } from '@/lib/timesheet';
import { cn } from '@/lib/utils';

const OVERTIME = 'text-amber-600 dark:text-amber-500';

/** Footer row of the weekly grid: daily totals + weekly total, overtime in amber. */
export function TimesheetWeekTotals({
  dailyTotals,
  weekTotal,
  weeklyCapacityHours,
}: {
  dailyTotals: number[];
  weekTotal: number;
  weeklyCapacityHours: number;
}) {
  const weekOvertime = weekTotal > weeklyCapacityHours * 3600;
  return (
    <TableRow className="bg-muted/50 font-medium hover:bg-muted/50">
      <TableCell>Total</TableCell>
      {dailyTotals.map((seconds, i) => {
        const overtime = seconds > DAILY_OVERTIME_SECONDS;
        return (
          <TableCell
            key={i}
            className={cn('text-center tabular-nums', overtime && OVERTIME)}
            title={overtime ? `Over ${DAILY_OVERTIME_SECONDS / 3600}h` : undefined}
          >
            <span className="inline-flex items-center gap-1">
              {overtime ? <AlertTriangle className="size-3.5" aria-label="Overtime" /> : null}
              {seconds > 0 ? formatHoursMinutes(seconds) : '—'}
            </span>
          </TableCell>
        );
      })}
      <TableCell
        className={cn('text-right tabular-nums', weekOvertime && OVERTIME)}
        title={`${formatDuration(weekTotal)} of ${weeklyCapacityHours}h capacity`}
      >
        <span className="inline-flex items-center gap-1">
          {weekOvertime ? <AlertTriangle className="size-3.5" aria-label="Weekly overtime" /> : null}
          {formatHoursMinutes(weekTotal)}
        </span>
      </TableCell>
    </TableRow>
  );
}
