'use client';

import { ImageOff } from 'lucide-react';
import { useEffect, useState } from 'react';

import { formatTime } from '@/components/reports/time/report-format';
import { fetchScreenshotUrl } from '@/hooks/use-activity-reports';
import { cn } from '@/lib/utils';
import type { ScreenshotItem } from '@/types/activities';

/**
 * Lazy-loaded (native `loading="lazy"`), blurred until loaded. If the signed
 * URL has expired it re-fetches once via /screenshots/:id/url.
 */
export function useScreenshotSrc(item: ScreenshotItem) {
  const [src, setSrc] = useState(item.url);
  const [retried, setRetried] = useState(false);
  const [failed, setFailed] = useState(!item.url);

  useEffect(() => {
    setSrc(item.url);
    setRetried(false);
    setFailed(!item.url);
  }, [item.id, item.url]);

  const onError = () => {
    if (retried) return setFailed(true);
    setRetried(true);
    fetchScreenshotUrl(item.id)
      .then((r) => setSrc(r.url))
      .catch(() => setFailed(true));
  };

  return { src, failed, onError };
}

export function ScreenshotThumbnail({
  item,
  timeZone,
  showUser,
  onOpen,
}: {
  item: ScreenshotItem;
  timeZone: string;
  showUser: boolean;
  onOpen: () => void;
}) {
  const { src, failed, onError } = useScreenshotSrc(item);
  const [loaded, setLoaded] = useState(false);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group overflow-hidden rounded-lg border bg-card text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative aspect-video bg-muted">
        {failed || !src ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
            <ImageOff className="size-5" aria-hidden />
            Image unavailable
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed Storage URL; next/image would proxy/cache it
          <img
            src={src}
            alt={`Screenshot from ${item.userName} at ${formatTime(item.capturedAt, timeZone)}`}
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={onError}
            className={cn(
              'h-full w-full object-cover transition-[filter,transform] duration-300 group-hover:scale-[1.02]',
              loaded ? 'blur-0' : 'blur-md',
            )}
          />
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
        <span className="font-medium tabular-nums">{formatTime(item.capturedAt, timeZone)}</span>
        {showUser ? <span className="truncate text-muted-foreground">{item.userName}</span> : null}
      </div>
    </button>
  );
}
