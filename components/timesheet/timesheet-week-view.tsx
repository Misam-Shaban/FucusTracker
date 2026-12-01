'use client';

import { useMemo, useState } from 'react';

import { useTimeEntries, useTimesheet } from '@/hooks/use-timesheet';
import { buildWeekGrid, DEFAULT_WEEKLY_CAPACITY_HOURS } from '@/lib/timesheet';

import { EntryFormDialog, type EntryDialogMode } from './entry-form-dialog';
import { IdleEntriesPanel } from './idle-entries-panel';
import { TimesheetWeekGrid } from './timesheet-week-grid';
import { TimesheetWeekToolbar } from './timesheet-week-toolbar';

/** Client container for /track/timesheet: toolbar + grid + away time + entry dialog. */
export function TimesheetWeekView({
  weekStart,
  currentWeekStart,
  today,
  tz,
}: {
  weekStart: string;
  currentWeekStart: string;
  /** User-local today (yyyy-MM-dd) — future days are not clickable. */
  today: string;
  tz: string;
}) {
  const summary = useTimesheet(weekStart);
  const entries = useTimeEntries(weekStart);
  const [dialog, setDialog] = useState<EntryDialogMode | null>(null);

  const grid = useMemo(() => buildWeekGrid(entries.data ?? [], weekStart), [entries.data, weekStart]);
  const idle = useMemo(() => (entries.data ?? []).filter((e) => e.isIdle), [entries.data]);
  const canEdit = summary.data?.permissions.canEdit ?? false;
  const capacity = summary.data?.weeklyCapacityHours ?? DEFAULT_WEEKLY_CAPACITY_HOURS;
  const error = summary.error ?? entries.error;

  // Default "Add entry" date: today if it's in this week, else the week's Monday.
  const defaultDate = grid.dates.includes(today) ? today : weekStart;

  return (
    <div className="space-y-4">
      <TimesheetWeekToolbar
        weekStart={weekStart}
        currentWeekStart={currentWeekStart}
        summary={summary.data}
        onAddEntry={() => setDialog({ kind: 'create', entryDate: defaultDate })}
      />

      {error ? (
        <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive" role="alert">
          {error.message}
        </p>
      ) : entries.isLoading || summary.isLoading ? (
        <div className="h-64 animate-pulse rounded-md border bg-muted/40" aria-busy />
      ) : (
        <>
          <TimesheetWeekGrid
            grid={grid}
            today={today}
            canEdit={canEdit}
            weeklyCapacityHours={capacity}
            onCellClick={(projectId, entryDate) => setDialog({ kind: 'create', projectId, entryDate })}
          />
          <IdleEntriesPanel
            entries={idle}
            tz={tz}
            canEdit={canEdit}
            onConvert={(entry) => setDialog({ kind: 'convert', entry })}
          />
        </>
      )}

      <EntryFormDialog mode={dialog} onClose={() => setDialog(null)} tz={tz} today={today} />
    </div>
  );
}
