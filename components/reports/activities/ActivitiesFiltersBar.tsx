'use client';

import { DateRangePicker } from '@/components/reports/time/DateRangePicker';
import { MultiSelectFilter } from '@/components/reports/time/MultiSelectFilter';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ActivitiesUrlPatch, ActivitiesUrlState } from '@/hooks/use-activities-url-state';
import { UNCATEGORIZED } from '@/lib/validations/activities';
import type { ActivitiesFilterOptions } from '@/types/activities';

const ALL = '__all__';

/** Date range + people (role-scoped) + category (Sites & Apps only). State lives in the URL. */
export function ActivitiesFiltersBar({
  state,
  update,
  today,
  options,
  showUsers,
}: {
  state: ActivitiesUrlState;
  update: (patch: ActivitiesUrlPatch) => void;
  today: string;
  options: ActivitiesFilterOptions;
  showUsers: boolean;
}) {
  return (
    <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background px-1 py-3">
      <DateRangePicker
        value={{ from: state.from, to: state.to }}
        today={today}
        onChange={(r) => update({ from: r.from, to: r.to })}
      />
      {showUsers ? (
        <MultiSelectFilter
          label="People"
          allLabel="Everyone"
          options={options.users.map((u) => ({
            id: u.id,
            label: u.isActive ? u.name : `${u.name} (inactive)`,
            muted: !u.isActive,
          }))}
          selected={state.users}
          onChange={(ids) => update({ users: ids.join(',') })}
        />
      ) : null}
      {state.tab === 'sites-apps' ? (
        <Select
          value={state.category || ALL}
          onValueChange={(v) => update({ category: v === ALL ? null : v })}
        >
          <SelectTrigger className="w-48" aria-label="Category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            {options.categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                <span className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                  {c.name}
                </span>
              </SelectItem>
            ))}
            <SelectItem value={UNCATEGORIZED}>Uncategorized</SelectItem>
          </SelectContent>
        </Select>
      ) : null}
    </div>
  );
}
