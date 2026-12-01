import { Badge } from '@/components/ui/badge';
import type { CalendarDayStatus } from '@/lib/attendance';
import { cn } from '@/lib/utils';

import { ATTENDANCE_STATUS_LABELS, STATUS_CELL_STYLES } from './attendance-format';

export function AttendanceStatusBadge({ status }: { status: CalendarDayStatus }) {
  if (!status) return <span className="text-sm text-muted-foreground">—</span>;
  return (
    <Badge variant="outline" className={cn('font-medium', STATUS_CELL_STYLES[status])}>
      {ATTENDANCE_STATUS_LABELS[status]}
    </Badge>
  );
}

/** Auto idle (gray) vs manual away (blue), per modules/attendance.md §4.3. */
export function AwayTypeBadge({ kind }: { kind: 'manual' | 'idle' }) {
  return kind === 'idle' ? (
    <Badge variant="outline" className="border-border bg-muted text-muted-foreground">
      Auto idle
    </Badge>
  ) : (
    <Badge
      variant="outline"
      className="border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300"
    >
      Manual
    </Badge>
  );
}
