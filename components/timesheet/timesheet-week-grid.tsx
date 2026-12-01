'use client';

import { format, parseISO } from 'date-fns';
import { Plus } from 'lucide-react';
import Link from 'next/link';

import { ColorDot } from '@/components/projects/ProjectBadges';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatHoursMinutes } from '@/lib/time';
import type { WeekGrid } from '@/lib/timesheet';
import { cn } from '@/lib/utils';

import { TimesheetWeekTotals } from './timesheet-week-totals';

/**
 * Weekly grid: rows = projects, cols = Mon–Sun (modules/timesheet.md §7.4).
 * Clicking a cell opens the entry form prefilled with that project + date.
 * Day headers link to the daily list, where entries are edited / deleted.
 * `readOnly` (approval review of someone else's week): no links, no clickable cells.
 */
export function TimesheetWeekGrid({
  grid,
  today,
  canEdit,
  weeklyCapacityHours,
  onCellClick,
  readOnly = false,
}: {
  grid: WeekGrid;
  today: string;
  canEdit: boolean;
  weeklyCapacityHours: number;
  onCellClick?: (projectId: string | null, date: string) => void;
  readOnly?: boolean;
}) {
  const editable = canEdit && !readOnly;
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table className="min-w-[720px]">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[28%]">Project</TableHead>
            {grid.dates.map((d) => {
              const date = parseISO(d);
              return (
                <TableHead key={d} className="text-center">
                  {readOnly ? (
                    <span className="inline-flex flex-col items-center px-1.5 py-0.5 leading-tight">
                      <span className="text-xs uppercase">{format(date, 'EEE')}</span>
                      <span className="tabular-nums">{format(date, 'd')}</span>
                    </span>
                  ) : (
                    <Link
                      href={`/track/timesheet/day/${d}`}
                      className={cn(
                        'inline-flex flex-col items-center rounded px-1.5 py-0.5 leading-tight hover:bg-accent',
                        d === today && 'font-semibold text-foreground',
                      )}
                    >
                      <span className="text-xs uppercase">{format(date, 'EEE')}</span>
                      <span className="tabular-nums">{format(date, 'd')}</span>
                    </Link>
                  )}
                </TableHead>
              );
            })}
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {grid.rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                No time logged this week.
                {editable ? ' Click a day below or use “Add entry” to start.' : null}
              </TableCell>
            </TableRow>
          ) : (
            grid.rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell>
                  <span className="flex items-center gap-2">
                    <ColorDot color={row.projectColor} />
                    <span className={cn('truncate', !row.projectId && 'italic text-muted-foreground')}>
                      {row.projectName}
                    </span>
                  </span>
                </TableCell>
                {row.days.map((seconds, i) => {
                  const date = grid.dates[i]!;
                  return (
                    <GridCell
                      key={date}
                      seconds={seconds}
                      count={row.counts[i] ?? 0}
                      disabled={!editable || date > today}
                      label={`Add time to ${row.projectName} on ${date}`}
                      onClick={() => onCellClick?.(row.projectId, date)}
                    />
                  );
                })}
                <TableCell className="text-right font-medium tabular-nums">
                  {formatHoursMinutes(row.total)}
                </TableCell>
              </TableRow>
            ))
          )}
          {editable ? (
            <TableRow className="hover:bg-transparent">
              <TableCell className="text-sm text-muted-foreground">Add time…</TableCell>
              {grid.dates.map((date) => (
                <GridCell
                  key={date}
                  seconds={0}
                  count={0}
                  disabled={date > today}
                  label={`Add entry on ${date}`}
                  onClick={() => onCellClick?.(null, date)}
                />
              ))}
              <TableCell />
            </TableRow>
          ) : null}
        </TableBody>
        <TableFooter>
          <TimesheetWeekTotals
            dailyTotals={grid.dailyTotals}
            weekTotal={grid.weekTotal}
            weeklyCapacityHours={weeklyCapacityHours}
          />
        </TableFooter>
      </Table>
    </div>
  );
}

function GridCell({
  seconds,
  count,
  disabled,
  label,
  onClick,
}: {
  seconds: number;
  count: number;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  const text = seconds > 0 ? formatHoursMinutes(seconds) : null;
  return (
    <TableCell className="p-1 text-center">
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-label={label}
        title={count > 1 ? `${count} entries` : undefined}
        className={cn(
          'group flex h-9 w-full items-center justify-center rounded-md text-sm tabular-nums transition-colors',
          'enabled:hover:bg-accent disabled:cursor-default',
          text ? 'font-medium' : 'text-muted-foreground/60',
        )}
      >
        {text ?? (
          <>
            <span className="group-enabled:group-hover:hidden">—</span>
            <Plus className="hidden size-4 group-enabled:group-hover:block" aria-hidden />
          </>
        )}
      </button>
    </TableCell>
  );
}
