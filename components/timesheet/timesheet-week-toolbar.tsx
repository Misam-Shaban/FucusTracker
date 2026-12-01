'use client';

import { format, parseISO } from 'date-fns';
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, Plus, Send, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useTimesheetAction } from '@/hooks/use-timesheet';
import { submitTimesheet } from '@/lib/actions/timesheet.actions';
import { formatDuration } from '@/lib/time';
import { addDaysToDateKey } from '@/lib/week';
import type { TimesheetSummary } from '@/types/timesheet';

import { StatusBadge } from './status-badge';

const weekHref = (weekStart: string) => `/track/timesheet?week=${weekStart}`;

function rangeLabel(weekStart: string): string {
  const start = parseISO(weekStart);
  const end = parseISO(addDaysToDateKey(weekStart, 6));
  const sameYear = start.getFullYear() === end.getFullYear();
  return `${format(start, sameYear ? 'MMM d' : 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
}

/** Week navigation, status, add + submit (modules/timesheet.md §7.2). */
export function TimesheetWeekToolbar({
  weekStart,
  currentWeekStart,
  summary,
  onAddEntry,
}: {
  weekStart: string;
  currentWeekStart: string;
  summary: TimesheetSummary | undefined;
  onAddEntry: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const submit = useTimesheetAction(submitTimesheet);
  const isFutureNext = addDaysToDateKey(weekStart, 7) > currentWeekStart;

  const onSubmit = async () => {
    try {
      await submit.mutateAsync(weekStart);
      toast.success('Timesheet submitted for approval');
      setConfirming(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not submit');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <div className="flex items-center">
            <Button asChild variant="outline" size="icon" className="size-8 rounded-r-none">
              <Link href={weekHref(addDaysToDateKey(weekStart, -7))} aria-label="Previous week">
                <ChevronLeft className="size-4" />
              </Link>
            </Button>
            {isFutureNext ? (
              <Button variant="outline" size="icon" className="size-8 rounded-l-none border-l-0" disabled aria-label="Next week">
                <ChevronRight className="size-4" />
              </Button>
            ) : (
              <Button asChild variant="outline" size="icon" className="size-8 rounded-l-none border-l-0">
                <Link href={weekHref(addDaysToDateKey(weekStart, 7))} aria-label="Next week">
                  <ChevronRight className="size-4" />
                </Link>
              </Button>
            )}
          </div>
          <span className="text-sm font-medium tabular-nums">{rangeLabel(weekStart)}</span>
          {weekStart !== currentWeekStart ? (
            <Button asChild variant="ghost" size="sm" className="h-8">
              <Link href={weekHref(currentWeekStart)}>This week</Link>
            </Button>
          ) : null}
          {summary ? <StatusBadge status={summary.status} /> : null}
        </div>

        <div className="flex items-center gap-2">
          {summary?.permissions.canEdit ? (
            <Button variant="outline" size="sm" onClick={onAddEntry}>
              <Plus className="size-4" />
              Add entry
            </Button>
          ) : null}
          {summary?.permissions.canSubmit ? (
            <Button size="sm" onClick={() => setConfirming(true)}>
              <Send className="size-4" />
              {summary.status === 'rejected' ? 'Resubmit' : 'Submit week'}
            </Button>
          ) : null}
        </div>
      </div>

      {summary ? <StatusBanner summary={summary} /> : null}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit timesheet?</AlertDialogTitle>
            <AlertDialogDescription>
              {rangeLabel(weekStart)}: {summary?.entryCount ?? 0}{' '}
              {summary?.entryCount === 1 ? 'entry' : 'entries'}, {formatDuration(summary?.totalSeconds ?? 0)}.
              Entries are locked once submitted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submit.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={submit.isPending}
              onClick={(e) => {
                e.preventDefault();
                void onSubmit();
              }}
            >
              {submit.isPending ? 'Submitting…' : 'Submit'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StatusBanner({ summary }: { summary: TimesheetSummary }) {
  if (summary.status === 'submitted') {
    return (
      <Banner tone="sky" icon={<Clock className="size-4" />}>
        Submitted — waiting for approval.
      </Banner>
    );
  }
  if (summary.status === 'approved') {
    return (
      <Banner tone="emerald" icon={<CheckCircle2 className="size-4" />}>
        Approved. This week is final.
      </Banner>
    );
  }
  if (summary.status === 'rejected') {
    return (
      <Banner tone="red" icon={<XCircle className="size-4" />}>
        <span className="font-medium">Rejected:</span> {summary.rejectionReason ?? 'No reason given'}
        <span className="text-muted-foreground"> — fix your entries and resubmit.</span>
      </Banner>
    );
  }
  return null;
}

const TONES = {
  sky: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200',
  emerald:
    'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
  red: 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200',
} as const;

function Banner({
  tone,
  icon,
  children,
}: {
  tone: keyof typeof TONES;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div role="status" className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${TONES[tone]}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <p>{children}</p>
    </div>
  );
}
