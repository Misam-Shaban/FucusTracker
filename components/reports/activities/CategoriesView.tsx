'use client';

import { useState } from 'react';

import { formatDuration } from '@/components/reports/time/report-format';
import { ReportEmptyState, ReportError } from '@/components/reports/time/ReportEmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { ActivitiesUrlState } from '@/hooks/use-activities-url-state';
import { useActivityCategories } from '@/hooks/use-activity-reports';
import { cn } from '@/lib/utils';
import { UNCATEGORIZED, type SitesAppsKind } from '@/lib/validations/activities';

import { PRODUCTIVITY_COLORS, PRODUCTIVITY_LABELS } from './activity-format';
import { SitesAppsTable } from './SitesAppsTable';

/** Card grid per category; click a card to drill into its apps & sites. */
export function CategoriesView({ state }: { state: ActivitiesUrlState }) {
  const { data, isLoading, error, isPlaceholderData } = useActivityCategories(state);
  const [selected, setSelected] = useState<string | null>(null);
  const [kind, setKind] = useState<SitesAppsKind>('both');

  if (error) return <ReportError error={error} />;
  if (isLoading || !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    );
  }
  if (data.totalTrackedSeconds === 0) {
    return <ReportEmptyState message="No categorized activity in this range." />;
  }

  const selectedCard = data.cards.find((c) => (c.category?.id ?? UNCATEGORIZED) === selected);

  return (
    <div className={cn('space-y-6 transition-opacity', isPlaceholderData && 'opacity-60')}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.cards.map((c) => {
          const id = c.category?.id ?? UNCATEGORIZED;
          const type = c.category?.productivityType ?? 'uncategorized';
          const active = selected === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              disabled={c.sampleCount === 0}
              onClick={() => setSelected(active ? null : id)}
              className={cn(
                'space-y-3 rounded-lg border bg-card p-4 text-left shadow-sm transition-colors hover:bg-accent/50 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-card',
                active && 'ring-2 ring-primary',
              )}
            >
              <div className="flex items-center gap-2">
                <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: c.category?.color ?? PRODUCTIVITY_COLORS.uncategorized }} aria-hidden />
                <span className="truncate font-medium">{c.category?.name ?? 'Uncategorized'}</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-semibold tabular-nums">{formatDuration(c.trackedSeconds)}</span>
                <span className="text-sm tabular-nums text-muted-foreground">{c.percent}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-muted">
                <div className="h-1.5 rounded-full" style={{ width: `${c.percent}%`, backgroundColor: c.category?.color ?? PRODUCTIVITY_COLORS.uncategorized }} />
              </div>
              <Badge variant="outline" className="gap-1.5 font-normal">
                <span className="size-2 rounded-full" style={{ backgroundColor: PRODUCTIVITY_COLORS[type] }} aria-hidden />
                {PRODUCTIVITY_LABELS[type]}
              </Badge>
            </button>
          );
        })}
      </div>

      {selected && selectedCard ? (
        <section className="space-y-3" aria-label={`Apps and sites in ${selectedCard.category?.name ?? 'Uncategorized'}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{selectedCard.category?.name ?? 'Uncategorized'} — apps &amp; sites</h2>
            <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
              Close
            </Button>
          </div>
          <SitesAppsTable range={state} kind={kind} category={selected} onKindChange={setKind} />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Select a category to see the apps and sites in it.</p>
      )}
    </div>
  );
}
