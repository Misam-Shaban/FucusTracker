import { addDays, startOfWeek } from 'date-fns';
import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz';

/**
 * Timezone-aware week helpers (see 01-architecture.md §6).
 *
 * - Weeks start on MONDAY in v1 (organizations.week_start_day is ignored for now).
 * - All returned `Date`s are real UTC instants, safe to compare with timestamptz columns.
 * - Never use `new Date().getDay()` for week boundaries — always go through these.
 */
export const WEEK_STARTS_ON = 1 as const; // Monday

/** `yyyy-MM-dd` key used for DATE columns (entry_date, week_start_date, ...). */
export const DATE_KEY_FORMAT = 'yyyy-MM-dd';

/** Start of the user-local week (Monday 00:00 in `tz`) as a UTC instant. */
export function getWeekStart(date: Date, tz: string): Date {
  const zoned = toZonedTime(date, tz);
  const localWeekStart = startOfWeek(zoned, { weekStartsOn: WEEK_STARTS_ON });
  return fromZonedTime(localWeekStart, tz);
}

/**
 * UTC range for the user-local week that begins at `weekStart`.
 * `from` is inclusive, `to` is EXCLUSIVE (next Monday 00:00 local) — query with
 * `>= from AND < to`. Adding days in local time keeps DST transitions correct.
 */
export function getWeekRange(weekStart: Date, tz: string): { from: Date; to: Date } {
  const localStart = toZonedTime(weekStart, tz);
  return {
    from: fromZonedTime(localStart, tz),
    to: fromZonedTime(addDays(localStart, 7), tz),
  };
}

/** Interpret `date`'s wall-clock fields as a time in `tz` and return the UTC instant. */
export function toUTC(date: Date, tz: string): Date {
  return fromZonedTime(date, tz);
}

/** Format a UTC instant in the given timezone using a date-fns format string. */
export function formatInTZ(date: Date, tz: string, fmt: string): string {
  return formatInTimeZone(date, tz, fmt);
}

/** User-local calendar date (`yyyy-MM-dd`) for a UTC instant. */
export function toDateKey(date: Date, tz: string): string {
  return formatInTimeZone(date, tz, DATE_KEY_FORMAT);
}

/** User-local Monday (`yyyy-MM-dd`) for a UTC instant — value for `week_start_date`. */
export function getWeekStartDateKey(date: Date, tz: string): string {
  return toDateKey(getWeekStart(date, tz), tz);
}

/** Midnight of a `yyyy-MM-dd` key in `tz`, as a UTC instant. */
export function dateKeyToUTC(dateKey: string, tz: string): Date {
  return fromZonedTime(`${dateKey}T00:00:00`, tz);
}

/** True if `tz` is a valid IANA timezone name. */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
