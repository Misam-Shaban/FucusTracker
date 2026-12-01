'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import type { TeamWeekRow } from '@/types/dashboard';

import { EmptyHint } from './DashboardCard';

const ROW_HEIGHT = 32;

type TooltipProps = {
  active?: boolean;
  payload?: Array<{ payload: TeamWeekRow }>;
};

function ChartTooltip({ active, payload }: TooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{row.fullName}</p>
      <p className="tabular-nums text-muted-foreground">{row.hours.toFixed(1)} h this week</p>
    </div>
  );
}

/**
 * Hours this week per person (or per team). One series → one hue, no legend;
 * horizontal bars so long names stay readable. A hidden table backs it for
 * screen readers.
 */
export function TeamWeekBarChart({ rows, caption }: { rows: TeamWeekRow[]; caption: string }) {
  if (rows.length === 0) return <EmptyHint>No team members assigned.</EmptyHint>;
  const height = Math.max(120, rows.length * ROW_HEIGHT + 32);
  return (
    <figure>
      <div style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={8}>
            <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
            <XAxis
              type="number"
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
              tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
              tickFormatter={(v: number) => `${v}h`}
            />
            <YAxis
              type="category"
              dataKey="fullName"
              width={120}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: 'hsl(var(--foreground))' }}
              tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)}
            />
            <Tooltip cursor={{ fill: 'hsl(var(--muted))', opacity: 0.6 }} content={<ChartTooltip />} />
            <Bar dataKey="hours" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Hours</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.userId}>
              <td>{r.fullName}</td>
              <td>{r.hours.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
