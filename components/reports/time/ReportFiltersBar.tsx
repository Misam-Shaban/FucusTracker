'use client';

import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { ReportUrlPatch, ReportUrlState } from '@/hooks/use-report-url-state';
import type { BillableFilter } from '@/lib/validations/reports';
import type { ReportFilterOptions } from '@/types/reports';

import { DateRangePicker } from './DateRangePicker';
import { MultiSelectFilter } from './MultiSelectFilter';

const BILLABLE_LABELS: Record<BillableFilter, string> = {
  all: 'Billable & non-billable',
  billable: 'Billable only',
  non_billable: 'Non-billable only',
};

/** Sticky filter bar shared by every Time sub-report. All state lives in the URL. */
export function ReportFiltersBar({
  state,
  update,
  today,
  options,
  showUsers,
}: {
  state: ReportUrlState;
  update: (patch: ReportUrlPatch) => void;
  today: string;
  options: ReportFilterOptions;
  /** Employees only ever see themselves, so the user filter is hidden. */
  showUsers: boolean;
}) {
  return (
    <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background px-1 py-3">
      <DateRangePicker
        value={{ from: state.from, to: state.to }}
        today={today}
        onChange={(r) => update({ from: r.from, to: r.to })}
      />
      <MultiSelectFilter
        label="Projects"
        allLabel="All projects"
        options={options.projects.map((p) => ({
          id: p.id,
          label: p.status === 'active' ? p.name : `${p.name} (${p.status})`,
          color: p.color,
          muted: p.status !== 'active',
        }))}
        selected={state.projects}
        onChange={(ids) => update({ projects: ids.join(',') })}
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
      <Select
        value={state.billable}
        onValueChange={(v) => update({ billable: v === 'all' ? null : v })}
      >
        <SelectTrigger className="w-52" aria-label="Billable filter">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(BILLABLE_LABELS) as BillableFilter[]).map((b) => (
            <SelectItem key={b} value={b}>
              {BILLABLE_LABELS[b]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex items-center gap-2">
        <Switch
          id="report-include-idle"
          checked={state.includeIdle}
          onCheckedChange={(on) => update({ idle: on ? 'true' : null })}
        />
        <Label htmlFor="report-include-idle" className="text-sm font-normal">
          Include idle time
        </Label>
      </div>
    </div>
  );
}
