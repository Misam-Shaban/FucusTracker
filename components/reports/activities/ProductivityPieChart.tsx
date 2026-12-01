'use client';

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

import { formatDuration } from '@/components/reports/time/report-format';
import type { ProductivityKey } from '@/types/activities';

import { PRODUCTIVITY_COLORS, PRODUCTIVITY_LABELS } from './activity-format';

type Datum = { type: ProductivityKey; seconds: number };

function ChartTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: Datum }> }) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{PRODUCTIVITY_LABELS[d.type]}</p>
      <p className="tabular-nums text-muted-foreground">{formatDuration(d.seconds)}</p>
    </div>
  );
}

/** Productive / Neutral / Unproductive (+ Uncategorized) donut with a legend that carries the numbers. */
export function ProductivityPieChart({ data }: { data: Datum[] }) {
  const total = data.reduce((a, d) => a + d.seconds, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="h-52 w-full max-w-[13rem]" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="seconds"
              nameKey="type"
              innerRadius="58%"
              outerRadius="92%"
              paddingAngle={data.length > 1 ? 1 : 0}
              stroke="hsl(var(--background))"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data.map((d) => (
                <Cell key={d.type} fill={PRODUCTIVITY_COLORS[d.type]} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="grid w-full flex-1 gap-2 text-sm">
        {data.map((d) => (
          <li key={d.type} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: PRODUCTIVITY_COLORS[d.type] }} />
            <span>{PRODUCTIVITY_LABELS[d.type]}</span>
            <span className="ml-auto tabular-nums">{formatDuration(d.seconds)}</span>
            <span className="w-12 text-right tabular-nums text-muted-foreground">
              {total > 0 ? Math.round((d.seconds / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
