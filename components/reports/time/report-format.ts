import { formatDuration, secondsToHours, TIME_FORMAT } from '@/lib/time';
import { dateKeyToUTC, formatInTZ } from '@/lib/week';

export { formatDuration };

/** 9000 → "2.5" (decimal hours, for charts). */
export const toHours = secondsToHours;

/** '2026-11-30' → "Mon, Nov 30" (calendar date, no TZ shift). */
export function formatDateKey(key: string, withYear = false): string {
  return formatInTZ(dateKeyToUTC(key, 'UTC'), 'UTC', withYear ? 'EEE, MMM d, yyyy' : 'EEE, MMM d');
}

/** ISO instant → "09:15 AM" in the viewer's timezone. */
export function formatTime(iso: string | null, timeZone: string): string {
  return iso ? formatInTZ(new Date(iso), timeZone, TIME_FORMAT) : '—';
}
