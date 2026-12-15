import { format, parseISO } from 'date-fns';

import { addDaysToDateKey, formatIsoInTZ } from '@/lib/week';

/** "Nov 24 – Nov 30, 2026" for a Monday date key. */
export function weekRangeLabel(weekStart: string): string {
  const start = parseISO(weekStart);
  const end = parseISO(addDaysToDateKey(weekStart, 6));
  const sameYear = start.getFullYear() === end.getFullYear();
  return `${format(start, sameYear ? 'MMM d' : 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
}

/** "Nov 28, 18:00" in the viewer's timezone, or an em dash. */
export function formatDateTime(isoString: string | null, timeZone: string): string {
  return isoString ? formatIsoInTZ(isoString, timeZone, 'MMM d, HH:mm') : '—';
}

export function personName(p: { fullName: string | null; email?: string | null }): string {
  return p.fullName || p.email || 'Unnamed user';
}
