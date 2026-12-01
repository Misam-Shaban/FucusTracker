'use client';

import {
  ACTIVITY_TABS,
  useActivitiesUrlState,
  type ActivityTab,
} from '@/hooks/use-activities-url-state';
import type { Role } from '@/lib/db/schema';
import { cn } from '@/lib/utils';
import type { ActivitiesFilterOptions } from '@/types/activities';

import { ActivitiesFiltersBar } from './ActivitiesFiltersBar';
import { ActivitiesSummaryView } from './ActivitiesSummaryView';
import { CategoriesView } from './CategoriesView';
import { ScreenshotsGallery } from './ScreenshotsGallery';
import { SitesAppsTable } from './SitesAppsTable';

const TAB_LABELS: Record<ActivityTab, string> = {
  summary: 'Summary',
  'sites-apps': 'Sites & Apps',
  categories: 'Categories',
  screenshots: 'Screenshots',
};

/** Reports → Computer Activities: filters + 4 tabs. State lives in the URL. */
export function ComputerActivitiesPage({
  viewer,
  timeZone,
  today,
  defaultRange,
  options,
}: {
  viewer: { id: string; role: Role };
  timeZone: string;
  today: string;
  defaultRange: { from: string; to: string };
  options: ActivitiesFilterOptions;
}) {
  const { state, update } = useActivitiesUrlState(defaultRange);
  const isEmployee = viewer.role === 'employee';

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Computer Activities</h1>
        <p className="text-sm text-muted-foreground">
          {isEmployee
            ? 'What the desktop agent recorded on your computer.'
            : viewer.role === 'manager'
              ? 'Desktop agent activity for you and your direct reports.'
              : 'Desktop agent activity across your organization.'}
        </p>
      </div>

      <ActivitiesFiltersBar state={state} update={update} today={today} options={options} showUsers={!isEmployee} />

      <div role="tablist" aria-label="Computer activities report" className="flex gap-1 overflow-x-auto border-b">
        {ACTIVITY_TABS.map((t) => {
          const active = state.tab === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              id={`activity-tab-${t}`}
              aria-selected={active}
              aria-controls="activity-panel"
              onClick={() => update({ tab: t === 'summary' ? null : t })}
              className={cn(
                '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {TAB_LABELS[t]}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id="activity-panel" aria-labelledby={`activity-tab-${state.tab}`}>
        {state.tab === 'summary' ? (
          <ActivitiesSummaryView state={state} />
        ) : state.tab === 'sites-apps' ? (
          <SitesAppsTable
            range={state}
            kind={state.kind}
            category={state.category}
            onKindChange={(k) => update({ kind: k === 'both' ? null : k })}
          />
        ) : state.tab === 'categories' ? (
          <CategoriesView state={state} />
        ) : (
          <ScreenshotsGallery state={state} update={update} timeZone={timeZone} showUser={!isEmployee} />
        )}
      </div>
    </div>
  );
}
