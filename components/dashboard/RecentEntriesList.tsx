import { format, parseISO } from 'date-fns';
import { Pencil } from 'lucide-react';
import Link from 'next/link';

import { ColorDot } from '@/components/projects/ProjectBadges';
import { Button } from '@/components/ui/button';
import { formatDuration } from '@/lib/time';
import type { RecentEntry } from '@/types/dashboard';

import { EmptyHint } from './DashboardCard';

/** Last 5 time entries, each with an edit shortcut to its day view. */
export function RecentEntriesList({ entries }: { entries: RecentEntry[] }) {
  if (entries.length === 0) {
    return <EmptyHint>No time entries yet. Start a timer or add a manual entry.</EmptyHint>;
  }
  return (
    <ul className="divide-y">
      {entries.map((e) => (
        <li key={e.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
          <ColorDot color={e.projectColor ?? '#94a3b8'} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{e.projectName ?? 'No project'}</p>
            <p className="truncate text-xs text-muted-foreground">
              {format(parseISO(e.entryDate), 'EEE d MMM')}
              {e.description ? ` · ${e.description}` : ''}
            </p>
          </div>
          <span className="text-sm tabular-nums">{formatDuration(e.durationSeconds)}</span>
          <Button asChild size="icon" variant="ghost" className="size-7">
            <Link href={`/track/timesheet/day/${e.entryDate}`} aria-label="Edit entry">
              <Pencil className="size-3.5" />
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
