import { formatInTimeZone } from 'date-fns-tz';

import { Badge } from '@/components/ui/badge';
import type { TimesheetStatus } from '@/lib/db/schema';
import { TIME_FORMAT } from '@/lib/time';
import { cn } from '@/lib/utils';

const STYLES: Record<TimesheetStatus, string> = {
  draft: 'text-muted-foreground',
  submitted: 'border-sky-300 text-sky-700 dark:border-sky-800 dark:text-sky-400',
  approved: 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-400',
  rejected: 'border-red-300 text-red-700 dark:border-red-800 dark:text-red-400',
};

export const TIMESHEET_STATUS_LABELS: Record<TimesheetStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
};

export function StatusBadge({ status }: { status: TimesheetStatus }) {
  return (
    <Badge variant="outline" className={cn('font-medium', STYLES[status])}>
      {TIMESHEET_STATUS_LABELS[status]}
    </Badge>
  );
}

/** "09:00 AM–05:30 PM" in `tz`, or null for duration-only entries. */
export function formatTimeRange(
  startTime: string | null,
  endTime: string | null,
  tz: string,
): string | null {
  if (!startTime) return null;
  const fmt = (iso: string) => formatInTimeZone(new Date(iso), tz, TIME_FORMAT);
  return `${fmt(startTime)}–${endTime ? fmt(endTime) : 'running'}`;
}
