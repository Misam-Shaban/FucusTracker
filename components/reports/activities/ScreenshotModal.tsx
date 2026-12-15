'use client';

import { ChevronLeft, ChevronRight, Download, ImageOff, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { formatDateKey } from '@/components/reports/time/report-format';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fetchScreenshotUrl } from '@/hooks/use-activity-reports';
import { TIME_WITH_SECONDS_FORMAT } from '@/lib/time';
import { formatInTZ } from '@/lib/week';
import type { ScreenshotItem } from '@/types/activities';

import { formatBytes } from './activity-format';
import { useScreenshotSrc } from './ScreenshotThumbnail';

/** Full-size screenshot + metadata, prev/next, and a Download button. */
export function ScreenshotModal({
  items,
  index,
  timeZone,
  onIndexChange,
  onClose,
}: {
  items: ScreenshotItem[];
  index: number | null;
  timeZone: string;
  onIndexChange: (i: number) => void;
  onClose: () => void;
}) {
  const item = index === null ? undefined : items[index];
  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl">
        {item && index !== null ? (
          <ModalBody
            key={item.id}
            item={item}
            timeZone={timeZone}
            hasPrev={index > 0}
            hasNext={index < items.length - 1}
            onPrev={() => onIndexChange(index - 1)}
            onNext={() => onIndexChange(index + 1)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ModalBody({
  item,
  timeZone,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
}: {
  item: ScreenshotItem;
  timeZone: string;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const { src, failed, onError } = useScreenshotSrc(item);
  const [downloading, setDownloading] = useState(false);

  const download = async () => {
    setDownloading(true);
    try {
      const { url } = await fetchScreenshotUrl(item.id, true);
      // Signed URL with `download=` → served as an attachment.
      window.location.assign(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="space-y-4"
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' && hasPrev) onPrev();
        if (e.key === 'ArrowRight' && hasNext) onNext();
      }}
    >
      <DialogHeader>
        <DialogTitle>{item.userName}</DialogTitle>
        <DialogDescription className="tabular-nums">
          {formatDateKey(item.dateKey, true)} · {formatInTZ(new Date(item.capturedAt), timeZone, TIME_WITH_SECONDS_FORMAT)} ·{' '}
          {item.width}×{item.height} · {formatBytes(item.fileSizeBytes)}
        </DialogDescription>
      </DialogHeader>
      <div className="flex max-h-[70vh] items-center justify-center overflow-hidden rounded-md bg-muted">
        {failed || !src ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <ImageOff className="size-6" aria-hidden />
            The image file is not available.
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed Storage URL
          <img src={src} alt={`Screenshot from ${item.userName}`} onError={onError} className="max-h-[70vh] w-auto object-contain" />
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1">
          <Button variant="outline" size="sm" disabled={!hasPrev} onClick={onPrev}>
            <ChevronLeft aria-hidden />
            Newer
          </Button>
          <Button variant="outline" size="sm" disabled={!hasNext} onClick={onNext}>
            Older
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <Button onClick={download} disabled={downloading || failed}>
          {downloading ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
          Download
        </Button>
      </div>
    </div>
  );
}
