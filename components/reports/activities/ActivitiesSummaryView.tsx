'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { formatDateKey, formatDuration, toHours } from '@/components/reports/time/report-format';
import { ReportEmptyState, ReportError } from '@/components/reports/time/ReportEmptyState';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { ActivitiesUrlState } from '@/hooks/use-activities-url-state';
import { useActivitiesSummary } from '@/hooks/use-activity-reports';
import { cn } from '@/lib/utils';
import type { NamedSeconds } from '@/types/activities';

import { ProductivityPieChart } from './ProductivityPieChart';

const EMPTY_MESSAGE = 'No computer activity recorded in this range.';

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="space-y-1 pt-6">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

function SecondsTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: { label: string; seconds: number } }> }) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{d.label}</p>
      <p className="tabular-nums text-muted-foreground">{formatDuration(d.seconds)}</p>
    </div>
  );
}

function TopAppsChart({ rows }: { rows: NamedSeconds[] }) {
  const data = rows.map((r) => ({ label: r.name, seconds: r.seconds, hours: toHours(r.seconds) }));
  return (
    <div style={{ height: Math.max(140, data.length * 30 + 32) }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
          <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `${v}h`} />
          <YAxis
            type="category"
            dataKey="label"
            width={130}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: 'hsl(var(--foreground))' }}
            tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 17)}…` : v)}
          />
          <Tooltip cursor={{ fill: 'hsl(var(--muted))', opacity: 0.6 }} content={<SecondsTooltip />} />
          <Bar dataKey="hours" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function RankedList({ rows, empty }: { rows: NamedSeconds[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = rows[0]?.seconds ?? 1;
  return (
    <ol className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.name} className="space-y-1">
          <div className="flex justify-between gap-2">
            <span className="truncate">{r.name}</span>
            <span className="tabular-nums text-muted-foreground">{formatDuration(r.seconds)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted">
            <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.seconds / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ActivitiesSummaryView({ state }: { state: ActivitiesUrlState }) {
  const { data, isLoading, error, isPlaceholderData } = useActivitiesSummary(state);

  if (error) return <ReportError error={error} />;
  if (isLoading || !data) {
    return (
      <div className="grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
        <Skeleton className="h-64 md:col-span-3" />
      </div>
    );
  }
  if (data.sampleCount === 0) return <ReportEmptyState message={EMPTY_MESSAGE} />;

  const productive = data.productivity.find((p) => p.type === 'productive')?.seconds ?? 0;
  const trend = data.daily.map((d) => ({ label: formatDateKey(d.date), seconds: d.trackedSeconds, hours: toHours(d.trackedSeconds) }));

  return (
    <div className={cn('space-y-4 transition-opacity', isPlaceholderData && 'opacity-60')}>
      <div className="grid gap-4 md:grid-cols-3">
        <Stat label="Tracked time" value={formatDuration(data.trackedSeconds)} hint="Active (non-idle) computer time" />
        <Stat label="Idle time" value={formatDuration(data.idleSeconds)} />
        <Stat
          label="Productive"
          value={data.trackedSeconds > 0 ? `${Math.round((productive / data.trackedSeconds) * 100)}%` : '—'}
          hint={`${formatDuration(productive)} of tracked time`}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Productivity</CardTitle>
          </CardHeader>
          <CardContent>
            {data.productivity.length ? (
              <ProductivityPieChart data={data.productivity} />
            ) : (
              <p className="text-sm text-muted-foreground">Only idle time in this range.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top apps</CardTitle>
          </CardHeader>
          <CardContent>
            {data.topApps.length ? <TopAppsChart rows={data.topApps} /> : <p className="text-sm text-muted-foreground">No active app time.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top sites</CardTitle>
          </CardHeader>
          <CardContent>
            <RankedList rows={data.topDomains} empty="No browser activity in this range." />
          </CardContent>
        </Card>
        {trend.length > 1 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Daily tracked time</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-52" aria-hidden>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />
                    <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `${v}h`} />
                    <Tooltip content={<SecondsTooltip />} />
                    <Line type="monotone" dataKey="hours" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3, fill: 'hsl(var(--background))' }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
