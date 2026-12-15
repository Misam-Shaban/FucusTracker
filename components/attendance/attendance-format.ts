import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

import type { CalendarDayStatus } from '@/lib/attendance';
import type { AttendanceStatus } from '@/lib/db/schema';
import { TIME_FORMAT } from '@/lib/time';

/** Display helpers shared by the attendance UI. */

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus | 'pending', string> = {
  present: 'Present',
  late: 'Late',
  absent: 'Absent',
  half_day: 'Half day',
  holiday: 'Holiday',
  weekend: 'Weekend',
  pending: 'Not clocked in',
};

/**
 * Calendar colors (modules/attendance.md §4.1): green = present, amber = late,
 * red = absent, gray = weekend, blue = holiday. Half day = orange.
 */
export const STATUS_CELL_STYLES: Record<NonNullable<CalendarDayStatus>, string> = {
  present:
    'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200',
  late: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
  absent:
    'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200',
  half_day:
    'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-200',
  holiday:
    'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200',
  weekend: 'border-border bg-muted/60 text-muted-foreground',
  pending: 'border-dashed border-primary/50 bg-background',
};

export const STATUS_DOT_STYLES: Record<NonNullable<CalendarDayStatus>, string> = {
  present: 'bg-emerald-500',
  late: 'bg-amber-500',
  absent: 'bg-red-500',
  half_day: 'bg-orange-500',
  holiday: 'bg-sky-500',
  weekend: 'bg-muted-foreground/40',
  pending: 'border border-primary bg-background',
};

/** "09:05 AM" in `tz`, or an em dash. */
export function formatTimeInTz(iso: string | null, tz: string): string {
  return iso ? formatInTimeZone(new Date(iso), tz, TIME_FORMAT) : '—';
}

/** ISO instant → `<input type="datetime-local">` value in `tz`. */
export function isoToLocalInput(iso: string | null, tz: string): string {
  return iso ? formatInTimeZone(new Date(iso), tz, "yyyy-MM-dd'T'HH:mm") : '';
}

/** `<input type="datetime-local">` value interpreted in `tz` → ISO instant (or null). */
export function localInputToIso(value: string, tz: string): string | null {
  if (!value) return null;
  const d = fromZonedTime(value.length === 16 ? `${value}:00` : value, tz);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
