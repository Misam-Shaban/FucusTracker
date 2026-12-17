'use client';

import { format, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight, Coffee, Pencil, Plus, Timer, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { ColorDot } from '@/components/projects/ProjectBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTimeEntries, useTimesheet, useTimesheetAction } from '@/hooks/use-timesheet';
import { deleteTimeEntry } from '@/lib/actions/time-entry.actions';
import { formatDuration } from '@/lib/time';
import { DAILY_OVERTIME_SECONDS, isRunningEntry, weekStartForEntryDate } from '@/lib/timesheet';
import { cn } from '@/lib/utils';
import { addDaysToDateKey } from '@/lib/week';
import type { TimeEntryItem } from '@/types/timesheet';

import { EntryFormDialog, type EntryDialogMode } from './entry-form-dialog';
import { formatTimeRange, StatusBadge } from './status-badge';

/** Single day's entries with inline edit / delete (modules/timesheet.md §7.2 DailyEntryList). */
export function DailyEntryList({ date, today, tz }: { date: string; today: string; tz: string }) {
  const weekStart = weekStartForEntryDate(date);
  // Reuses the week query (and cache key) and filters to the day.
  const entries = useTimeEntries(weekStart);
  const summary = useTimesheet(weekStart);
  const remove = useTimesheetAction(deleteTimeEntry);
  const [dialog, setDialog] = useState<EntryDialogMode | null>(null);

  const dayEntries = useMemo(
    () => (entries.data ?? []).filter((e) => e.entryDate === date),
    [entries.data, date],
  );
  const total = dayEntries
    .filter((e) => !e.isIdle && !isRunningEntry(e))
    .reduce((s, e) => s + e.durationSeconds, 0);
  const canEdit = summary.data?.permissions.canEdit ?? false;
  const nextDay = addDaysToDateKey(date, 1);

  const onDelete = async (entry: TimeEntryItem) => {
    if (!window.confirm('Delete this entry? This cannot be undone.')) return;
    try {
      await remove.mutateAsync(entry.id);
      toast.success('Entry deleted');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <div className="flex items-center">
            <Button asChild variant="outline" size="icon" className="size-8 rounded-r-none">
              <Link href={`/track/timesheet/day/${addDaysToDateKey(date, -1)}`} aria-label="Previous day">
                <ChevronLeft className="size-4" />
              </Link>
            </Button>
            {nextDay > today ? (
              <Button variant="outline" size="icon" className="size-8 rounded-l-none border-l-0" disabled aria-label="Next day">
                <ChevronRight className="size-4" />
              </Button>
            ) : (
              <Button asChild variant="outline" size="icon" className="size-8 rounded-l-none border-l-0">
                <Link href={`/track/timesheet/day/${nextDay}`} aria-label="Next day">
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
            )}
          </div>
          <span className="text-sm font-medium">{format(parseISO(date), 'EEEE, MMM d, yyyy')}</span>
          {summary.data ? <StatusBadge status={summary.data.status} /> : null}
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href={`/track/timesheet?week=${weekStart}`}>Week view</Link>
          </Button>
          {canEdit && date <= today ? (
            <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'create', entryDate: date })}>
              <Plus className="size-4" />
              Add entry
            </Button>
          ) : null}
        </div>
      </div>

      {entries.error ? (
        <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive" role="alert">
          {entries.error.message}
        </p>
      ) : entries.isLoading ? (
        <div className="h-40 animate-pulse rounded-md border bg-muted/40" aria-busy />
      ) : dayEntries.length === 0 ? (
        <p className="rounded-md border py-10 text-center text-sm text-muted-foreground">
          No entries on this day.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {dayEntries.map((e) => {
            const running = isRunningEntry(e);
            return (
              <li
                key={e.id}
                className={cn(
                  'flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-4',
                  e.isIdle && 'bg-amber-50/60 dark:bg-amber-950/20',
                )}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {e.isIdle ? (
                    <Coffee className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-label="Away time" />
                  ) : (
                    <ColorDot color={e.projectColor ?? '#94a3b8'} className="mt-1.5" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-sm font-medium">
                      {e.isIdle ? 'Away time' : (e.projectName ?? 'No project')}
                    </p>
                    {e.description ? (
                      <p className="line-clamp-2 text-sm text-muted-foreground">{e.description}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {running ? (
                        <Badge variant="secondary" className="gap-1 font-normal">
                          <Timer className="size-3" /> Running
                        </Badge>
                      ) : null}
                      {e.isBillable ? (
                        <Badge variant="outline" className="font-normal">
                          Billable
                        </Badge>
                      ) : null}
                      {e.source !== 'manual' ? (
                        <Badge variant="outline" className="font-normal text-muted-foreground">
                          {e.source === 'timer' ? 'Timer' : 'Desktop'}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4 sm:justify-end">
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {formatTimeRange(e.startTime, e.endTime, tz) ?? 'Duration only'}
                  </span>
                  <span className="w-16 text-right text-sm font-medium tabular-nums">
                    {running ? '—' : formatDuration(e.durationSeconds)}
                  </span>
                  {canEdit && !running ? (
                    <span className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        aria-label={e.isIdle ? 'Convert away time' : 'Edit entry'}
                        onClick={() => setDialog({ kind: e.isIdle ? 'convert' : 'edit', entry: e })}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        aria-label="Delete entry"
                        disabled={remove.isPending}
                        onClick={() => void onDelete(e)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div
        className={cn(
          'flex justify-end gap-2 text-sm',
          total > DAILY_OVERTIME_SECONDS && 'text-amber-600 dark:text-amber-500',
        )}
      >
        <span className="text-muted-foreground">Day total</span>
        <span className="font-semibold tabular-nums">{formatDuration(total)}</span>
      </div>

      <EntryFormDialog mode={dialog} onClose={() => setDialog(null)} tz={tz} today={today} />
    </div>
  );
}
