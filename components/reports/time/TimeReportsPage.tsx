'use client';

import { REPORT_TABS, useReportUrlState, type ReportTab } from '@/hooks/use-report-url-state';
import type { Role } from '@/lib/db/schema';
import { cn } from '@/lib/utils';
import type { ReportFilterOptions } from '@/types/reports';

import { ByDayView } from './ByDayView';
import { DetailsView } from './DetailsView';
import { ExportButton } from './ExportButton';
import { ReportFiltersBar } from './ReportFiltersBar';
import { SummaryView } from './SummaryView';

const TAB_LABELS: Record<ReportTab, string> = { summary: 'Summary', details: 'Details', 'by-day': 'By Day' };

/** Reports → Time: filter bar + Summary / Details / By Day tabs. State lives in the URL. */
export function TimeReportsPage({
  viewer,
  timeZone,
  today,
  defaultRange,
  options,
}: {
  viewer: { id: string; role: Role };
  timeZone: string;
  /** User-local today (`yyyy-MM-dd`). */
  today: string;
  /** "This week" in the user's timezone. */
  defaultRange: { from: string; to: string };
  options: ReportFilterOptions;
}) {
  const { state, update } = useReportUrlState(defaultRange);
  const isEmployee = viewer.role === 'employee';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Time Reports</h1>
          <p className="text-sm text-muted-foreground">
            {isEmployee
              ? 'Your tracked time.'
              : viewer.role === 'manager'
                ? 'Tracked time for you and your direct reports.'
                : 'Tracked time across your organization.'}
          </p>
        </div>
        <ExportButton state={state} timeZone={timeZone} />
      </div>

      <ReportFiltersBar
        state={state}
        update={update}
        today={today}
        options={options}
        showUsers={!isEmployee}
      />

      <div role="tablist" aria-label="Time report" className="flex gap-1 border-b">
        {REPORT_TABS.map((t) => {
          const active = state.tab === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              id={`report-tab-${t}`}
              aria-selected={active}
              aria-controls="report-panel"
              onClick={() => update({ tab: t === 'summary' ? null : t })}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {TAB_LABELS[t]}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id="report-panel" aria-labelledby={`report-tab-${state.tab}`}>
        {state.tab === 'summary' ? (
          <SummaryView state={state} update={update} />
        ) : state.tab === 'details' ? (
          <DetailsView state={state} update={update} timeZone={timeZone} showUser={!isEmployee} />
        ) : (
          <ByDayView
            state={state}
            onDrillDown={(date) => update({ tab: 'details', from: date, to: date })}
          />
        )}
      </div>
    </div>
  );
}
