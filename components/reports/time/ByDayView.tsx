'use client';

import { ChevronRight } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { ReportUrlState } from '@/hooks/use-report-url-state';
import { useTimeByDay } from '@/hooks/use-time-reports';
import { cn } from '@/lib/utils';
import { getWeekStartForDateKey } from '@/lib/week';

import { formatDateKey, formatDuration } from './report-format';
import { ReportEmptyState, ReportError } from './ReportEmptyState';

/** One row per date in range (Monday rows start a new week). Click a day → Details for that day. */
export function ByDayView({
  state,
  onDrillDown,
}: {
  state: ReportUrlState;
  onDrillDown: (date: string) => void;
}) {
  const { data, isLoading, error, isPlaceholderData } = useTimeByDay(state, true);

  if (error) return <ReportError error={error} />;
  if (isLoading || !data) return <Skeleton className="h-80 w-full" />;
  if (data.totals.entryCount === 0) return <ReportEmptyState />;

  return (
    <Table className={cn('transition-opacity', isPlaceholderData && 'opacity-60')}>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="text-right">Billable</TableHead>
          {state.includeIdle ? <TableHead className="text-right">Idle</TableHead> : null}
          <TableHead className="text-right">Entries</TableHead>
          <TableHead className="w-10">
            <span className="sr-only">Open</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.rows.map((r, i) => {
          const empty = r.entryCount === 0;
          const weekBreak = i > 0 && getWeekStartForDateKey(r.date) === r.date;
          return (
            <TableRow
              key={r.date}
              className={cn(
                weekBreak && 'border-t-2',
                empty ? 'text-muted-foreground' : 'cursor-pointer',
              )}
              onClick={empty ? undefined : () => onDrillDown(r.date)}
            >
              <TableCell className="whitespace-nowrap">
                {empty ? (
                  formatDateKey(r.date, true)
                ) : (
                  <button
                    type="button"
                    className="font-medium hover:underline"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDrillDown(r.date);
                    }}
                  >
                    {formatDateKey(r.date, true)}
                  </button>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{empty ? '—' : formatDuration(r.totalSeconds)}</TableCell>
              <TableCell className="text-right tabular-nums">{empty ? '—' : formatDuration(r.billableSeconds)}</TableCell>
              {state.includeIdle ? (
                <TableCell className="text-right tabular-nums">{empty ? '—' : formatDuration(r.idleSeconds)}</TableCell>
              ) : null}
              <TableCell className="text-right tabular-nums">{empty ? '—' : r.entryCount}</TableCell>
              <TableCell>{empty ? null : <ChevronRight className="size-4 text-muted-foreground" aria-hidden />}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell className="font-medium">Total</TableCell>
          <TableCell className="text-right tabular-nums font-medium">{formatDuration(data.totals.totalSeconds)}</TableCell>
          <TableCell className="text-right tabular-nums">{formatDuration(data.totals.billableSeconds)}</TableCell>
          {state.includeIdle ? (
            <TableCell className="text-right tabular-nums">{formatDuration(data.totals.idleSeconds)}</TableCell>
          ) : null}
          <TableCell className="text-right tabular-nums">{data.totals.entryCount}</TableCell>
          <TableCell />
        </TableRow>
      </TableFooter>
    </Table>
  );
}
