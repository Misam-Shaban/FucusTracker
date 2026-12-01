'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Card, CardContent } from '@/components/ui/card';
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
import type { ReportUrlPatch, ReportUrlState } from '@/hooks/use-report-url-state';
import { useTimeSummary } from '@/hooks/use-time-reports';
import { cn } from '@/lib/utils';
import type { SummaryGroupBy } from '@/lib/validations/reports';
import type { SummaryRow, TimeTotals } from '@/types/reports';

import { formatDateKey, formatDuration, toHours } from './report-format';
import { ReportEmptyState, ReportError } from './ReportEmptyState';

const GROUP_LABELS: Record<SummaryGroupBy, string> = { project: 'Project', user: 'User', day: 'Day' };
const NO_PROJECT_COLOR = 'hsl(var(--muted-foreground))';

/** Project | User | Day segmented toggle. */
export function SummaryGroupToggle({
  value,
  onChange,
}: {
  value: SummaryGroupBy;
  onChange: (v: SummaryGroupBy) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Group by" className="inline-flex rounded-md border p-0.5">
      {(Object.keys(GROUP_LABELS) as SummaryGroupBy[]).map((g) => (
        <button
          key={g}
          type="button"
          role="radio"
          aria-checked={value === g}
          onClick={() => onChange(g)}
          className={cn(
            'rounded px-3 py-1 text-sm font-medium transition-colors',
            value === g ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {GROUP_LABELS[g]}
        </button>
      ))}
    </div>
  );
}

type ChartDatum = { label: string; hours: number; seconds: number; color: string };

function ChartTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ChartDatum }> }) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{d.label}</p>
      <p className="tabular-nums text-muted-foreground">{formatDuration(d.seconds)}</p>
    </div>
  );
}

function rowLabel(row: SummaryRow, groupBy: SummaryGroupBy): string {
  return groupBy === 'day' && row.key ? formatDateKey(row.key) : row.label;
}

/**
 * Project → pie (project colours); User → horizontal bars; Day → vertical bars.
 * Single-series bars use one hue. The table below carries the exact numbers.
 */
function SummaryChart({ rows, groupBy }: { rows: SummaryRow[]; groupBy: SummaryGroupBy }) {
  const data: ChartDatum[] = rows.map((r) => ({
    label: rowLabel(r, groupBy),
    hours: toHours(r.totalSeconds),
    seconds: r.totalSeconds,
    color: r.color ?? (groupBy === 'project' ? NO_PROJECT_COLOR : 'hsl(var(--primary))'),
  }));
  const axisTick = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' };

  if (groupBy === 'project') {
    return (
      <div className="flex flex-col items-center gap-4 sm:flex-row" aria-hidden>
        <div className="h-64 w-full max-w-xs">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="seconds"
                nameKey="label"
                innerRadius="55%"
                outerRadius="90%"
                paddingAngle={data.length > 1 ? 1 : 0}
                stroke="hsl(var(--background))"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {data.map((d) => (
                  <Cell key={d.label} fill={d.color} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="grid flex-1 gap-1.5 text-sm">
          {data.slice(0, 10).map((d) => (
            <li key={d.label} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
              <span className="truncate">{d.label}</span>
              <span className="ml-auto tabular-nums text-muted-foreground">{formatDuration(d.seconds)}</span>
            </li>
          ))}
          {data.length > 10 ? (
            <li className="text-xs text-muted-foreground">+{data.length - 10} more in the table below</li>
          ) : null}
        </ul>
      </div>
    );
  }

  if (groupBy === 'user') {
    const height = Math.max(140, data.length * 32 + 32);
    return (
      <div style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={8}>
            <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
            <XAxis type="number" tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(v: number) => `${v}h`} />
            <YAxis
              type="category"
              dataKey="label"
              width={130}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: 'hsl(var(--foreground))' }}
              tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)}
            />
            <Tooltip cursor={{ fill: 'hsl(var(--muted))', opacity: 0.6 }} content={<ChartTooltip />} />
            <Bar dataKey="hours" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className="h-64" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} minTickGap={12} />
          <YAxis tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(v: number) => `${v}h`} />
          <Tooltip cursor={{ fill: 'hsl(var(--muted))', opacity: 0.6 }} content={<ChartTooltip />} />
          <Bar dataKey="hours" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function TotalsCells({ t, showIdle }: { t: TimeTotals; showIdle: boolean }) {
  return (
    <>
      <TableCell className="text-right tabular-nums font-medium">{formatDuration(t.totalSeconds)}</TableCell>
      <TableCell className="text-right tabular-nums">{formatDuration(t.billableSeconds)}</TableCell>
      <TableCell className="text-right tabular-nums">{formatDuration(t.nonBillableSeconds)}</TableCell>
      {showIdle ? <TableCell className="text-right tabular-nums">{formatDuration(t.idleSeconds)}</TableCell> : null}
    </>
  );
}

export function SummaryView({
  state,
  update,
}: {
  state: ReportUrlState;
  update: (patch: ReportUrlPatch) => void;
}) {
  const { data, isLoading, error, isPlaceholderData } = useTimeSummary(state, true);
  const groupBy = state.groupBy;
  // Placeholder data may belong to the previous grouping while the new one loads.
  const report = data && data.groupBy === groupBy ? data : undefined;

  return (
    <div className="space-y-4">
      <SummaryGroupToggle value={groupBy} onChange={(g) => update({ groupBy: g === 'project' ? null : g })} />
      {error ? (
        <ReportError error={error} />
      ) : isLoading || !report ? (
        <div className="space-y-4">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : report.rows.length === 0 ? (
        <ReportEmptyState />
      ) : (
        <div className={cn('space-y-4 transition-opacity', isPlaceholderData && 'opacity-60')}>
          <Card>
            <CardContent className="pt-6">
              <SummaryChart rows={report.rows} groupBy={groupBy} />
            </CardContent>
          </Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{GROUP_LABELS[groupBy]}</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Billable</TableHead>
                <TableHead className="text-right">Non-billable</TableHead>
                {state.includeIdle ? <TableHead className="text-right">Idle</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.rows.map((r) => (
                <TableRow key={r.key ?? '__none__'}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      {groupBy === 'project' ? (
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: r.color ?? NO_PROJECT_COLOR }}
                          aria-hidden
                        />
                      ) : null}
                      <span className={r.key ? undefined : 'text-muted-foreground'}>{rowLabel(r, groupBy)}</span>
                    </span>
                  </TableCell>
                  <TotalsCells t={r} showIdle={state.includeIdle} />
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="font-medium">Total</TableCell>
                <TotalsCells t={report.totals} showIdle={state.includeIdle} />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </div>
  );
}
