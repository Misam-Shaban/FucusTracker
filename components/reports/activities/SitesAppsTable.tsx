'use client';

import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';

import { formatDuration } from '@/components/reports/time/report-format';
import { ReportEmptyState, ReportError } from '@/components/reports/time/ReportEmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSitesApps } from '@/hooks/use-activity-reports';
import { cn } from '@/lib/utils';
import type { SitesAppsKind } from '@/lib/validations/activities';
import type { SitesAppsRow } from '@/types/activities';

type SortKey = 'name' | 'category' | 'time' | 'samples';

const KIND_LABELS: Record<SitesAppsKind, string> = { apps: 'Apps', sites: 'Sites', both: 'Both' };

export function KindToggle({ value, onChange }: { value: SitesAppsKind; onChange: (k: SitesAppsKind) => void }) {
  return (
    <div role="radiogroup" aria-label="Show" className="inline-flex rounded-md border p-0.5">
      {(Object.keys(KIND_LABELS) as SitesAppsKind[]).map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={cn(
            'rounded px-3 py-1 text-sm font-medium transition-colors',
            value === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {KIND_LABELS[k]}
        </button>
      ))}
    </div>
  );
}

function compare(a: SitesAppsRow, b: SitesAppsRow, key: SortKey): number {
  switch (key) {
    case 'name':
      return a.name.localeCompare(b.name);
    case 'category':
      return (a.category?.name ?? '￿').localeCompare(b.category?.name ?? '￿');
    case 'time':
      return a.trackedSeconds - b.trackedSeconds;
    case 'samples':
      return a.sampleCount - b.sampleCount;
  }
}

/** Every app / site with time spent. Sorted by time desc; click headers to re-sort. */
export function SitesAppsTable({
  range,
  kind,
  category,
  onKindChange,
}: {
  range: { from: string; to: string; users: string[] };
  kind: SitesAppsKind;
  /** Category id, `uncategorized`, or '' for all. */
  category: string;
  onKindChange: (k: SitesAppsKind) => void;
}) {
  const { data, isLoading, error, isPlaceholderData } = useSitesApps(range, { kind, category });
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'time', dir: 'desc' });

  const rows = useMemo(() => {
    const list = [...(data?.rows ?? [])];
    list.sort((a, b) => compare(a, b, sort.key) * (sort.dir === 'asc' ? 1 : -1));
    return list;
  }, [data, sort]);

  const header = (key: SortKey, label: string, className?: string) => {
    const active = sort.key === key;
    const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
    return (
      <TableHead className={className} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button
          type="button"
          className={cn('inline-flex items-center gap-1 hover:text-foreground', active && 'text-foreground')}
          onClick={() =>
            setSort((s) => ({
              key,
              dir: s.key === key ? (s.dir === 'desc' ? 'asc' : 'desc') : key === 'name' || key === 'category' ? 'asc' : 'desc',
            }))
          }
        >
          {label}
          <Icon className="size-3.5" aria-hidden />
        </button>
      </TableHead>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <KindToggle value={kind} onChange={onKindChange} />
        {data ? (
          <p className="text-sm text-muted-foreground tabular-nums">
            {data.rows.length.toLocaleString()} {data.rows.length === 1 ? 'row' : 'rows'} · {formatDuration(data.totalTrackedSeconds)} tracked
          </p>
        ) : null}
      </div>
      {error ? (
        <ReportError error={error} />
      ) : isLoading || !data ? (
        <Skeleton className="h-72 w-full" />
      ) : rows.length === 0 ? (
        <ReportEmptyState message="No apps or sites found for these filters." />
      ) : (
        <>
          <Table className={cn('transition-opacity', isPlaceholderData && 'opacity-60')}>
            <TableHeader>
              <TableRow>
                {header('name', kind === 'sites' ? 'Site' : kind === 'apps' ? 'App' : 'App / Site')}
                {header('category', 'Category')}
                {header('time', 'Time', 'text-right')}
                <TableHead className="w-40">% of total</TableHead>
                {header('samples', 'Samples', 'text-right')}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className="max-w-xs">
                    <span className="block truncate" title={r.name}>
                      {r.app && r.domain ? (
                        <>
                          {r.app} <span className="text-muted-foreground">· {r.domain}</span>
                        </>
                      ) : (
                        r.name
                      )}
                    </span>
                  </TableCell>
                  <TableCell>
                    {r.category ? (
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <span className="size-2.5 rounded-full" style={{ backgroundColor: r.category.color }} aria-hidden />
                        {r.category.name}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Uncategorized</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatDuration(r.trackedSeconds)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-muted">
                        <div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.min(100, r.percent)}%` }} />
                      </div>
                      <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">{r.percent}%</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.sampleCount.toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data.truncated ? (
            <p className="text-xs text-muted-foreground">Showing the top {data.rows.length} rows. Narrow the filters to see the rest.</p>
          ) : null}
        </>
      )}
    </div>
  );
}
