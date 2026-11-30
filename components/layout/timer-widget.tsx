'use client';

import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatClock } from '@/lib/time';

/** Placeholder — wired to /api/timer/* in Phase 3 (modules/timesheet.md). */
export function TimerWidget() {
  return (
    <div className="flex items-center gap-2 rounded-md border px-2 py-1">
      <span className="font-mono text-sm tabular-nums text-muted-foreground">{formatClock(0)}</span>
      <Button size="icon" variant="ghost" className="size-7" disabled aria-label="Start timer">
        <Play className="size-4" />
      </Button>
    </div>
  );
}
