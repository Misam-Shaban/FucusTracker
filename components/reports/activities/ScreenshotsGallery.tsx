'use client';

import { CameraOff } from 'lucide-react';
import { useState } from 'react';

import { formatDateKey } from '@/components/reports/time/report-format';
import { ReportEmptyState, ReportError } from '@/components/reports/time/ReportEmptyState';
import { Pagination } from '@/components/team/Pagination';
import { Skeleton } from '@/components/ui/skeleton';
import type { ActivitiesUrlPatch, ActivitiesUrlState } from '@/hooks/use-activities-url-state';
import { useScreenshots } from '@/hooks/use-activity-reports';
import { cn } from '@/lib/utils';
import type { ScreenshotItem } from '@/types/activities';

import { ScreenshotModal } from './ScreenshotModal';
import { ScreenshotThumbnail } from './ScreenshotThumbnail';

export function ScreenshotDisabledBanner() {
  return (
    <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
      <CameraOff className="size-4 shrink-0" aria-hidden />
      Screenshots are disabled by your admin. Older screenshots are still shown below.
    </div>
  );
}

function groupByDate(items: ScreenshotItem[]): Array<{ date: string; items: Array<{ item: ScreenshotItem; index: number }> }> {
  const groups: Array<{ date: string; items: Array<{ item: ScreenshotItem; index: number }> }> = [];
  items.forEach((item, index) => {
    const last = groups.at(-1);
    if (last && last.date === item.dateKey) last.items.push({ item, index });
    else groups.push({ date: item.dateKey, items: [{ item, index }] });
  });
  return groups;
}

/** Date-grouped grid (newest first), 48 per page, click → modal. */
export function ScreenshotsGallery({
  state,
  update,
  timeZone,
  showUser,
}: {
  state: ActivitiesUrlState;
  update: (patch: ActivitiesUrlPatch) => void;
  timeZone: string;
  showUser: boolean;
}) {
  const { data, isLoading, error, isPlaceholderData } = useScreenshots(state);
  const [open, setOpen] = useState<number | null>(null);

  if (error) return <ReportError error={error} />;
  if (isLoading || !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="aspect-video" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!data.screenshotsEnabled ? <ScreenshotDisabledBanner /> : null}
      {data.total === 0 ? (
        <ReportEmptyState message="No screenshots in this range." />
      ) : (
        <div className={cn('space-y-6 transition-opacity', isPlaceholderData && 'opacity-60')}>
          {groupByDate(data.items).map((g) => (
            <section key={g.date} className="space-y-3">
              <h2 className="text-sm font-semibold text-muted-foreground">
                {formatDateKey(g.date, true)} <span className="font-normal">· {g.items.length}</span>
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                {g.items.map(({ item, index }) => (
                  <ScreenshotThumbnail
                    key={item.id}
                    item={item}
                    timeZone={timeZone}
                    showUser={showUser}
                    onOpen={() => setOpen(index)}
                  />
                ))}
              </div>
            </section>
          ))}
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPageChange={(p) => {
              setOpen(null);
              update({ page: p === 1 ? null : String(p) });
            }}
          />
        </div>
      )}
      <ScreenshotModal
        items={data.items}
        index={open}
        timeZone={timeZone}
        onIndexChange={setOpen}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}
