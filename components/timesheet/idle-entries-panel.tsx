'use client';

import { format, parseISO } from 'date-fns';
import { Coffee, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTimesheetAction } from '@/hooks/use-timesheet';
import { deleteTimeEntry } from '@/lib/actions/time-entry.actions';
import { formatDuration } from '@/lib/time';
import type { TimeEntryItem } from '@/types/timesheet';

import { formatTimeRange } from './status-badge';

/**
 * Away time from the desktop agent (is_idle = true). Not counted in totals
 * until converted to a project (modules/timesheet.md §3.5, §8.6).
 */
export function IdleEntriesPanel({
  entries,
  tz,
  canEdit,
  onConvert,
}: {
  entries: TimeEntryItem[];
  tz: string;
  canEdit: boolean;
  onConvert: (entry: TimeEntryItem) => void;
}) {
  const remove = useTimesheetAction(deleteTimeEntry);
  if (entries.length === 0) return null;
  const total = entries.reduce((s, e) => s + e.durationSeconds, 0);

  const onDelete = async (entry: TimeEntryItem) => {
    if (!window.confirm('Delete this away time? This cannot be undone.')) return;
    try {
      await remove.mutateAsync(entry.id);
      toast.success('Away time deleted');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete');
    }
  };

  return (
    <Card className="border-amber-300 dark:border-amber-800">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Coffee className="size-4 text-amber-600 dark:text-amber-500" aria-hidden />
          Away time
          <span className="text-sm font-normal text-muted-foreground">
            · {entries.length} · {formatDuration(total)}
          </span>
        </CardTitle>
        <CardDescription>
          Detected by the desktop app while you were idle. Not counted in your totals until converted.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 text-sm">
              <span className="w-24 shrink-0 font-medium">{format(parseISO(e.entryDate), 'EEE, MMM d')}</span>
              <span className="tabular-nums text-muted-foreground">
                {formatTimeRange(e.startTime, e.endTime, tz) ?? '—'}
              </span>
              <span className="tabular-nums">{formatDuration(e.durationSeconds)}</span>
              {canEdit ? (
                <span className="ml-auto flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => onConvert(e)}>
                    Convert
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    aria-label="Delete away time"
                    disabled={remove.isPending}
                    onClick={() => void onDelete(e)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
