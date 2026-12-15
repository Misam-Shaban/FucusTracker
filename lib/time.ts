/**
 * Duration formatting / parsing helpers (all durations are integer seconds) and
 * the 12-hour display patterns for times of day.
 */

/**
 * date-fns patterns for every time of day shown to users. Display only:
 * `<input type="time">` values, DB columns and API payloads stay 24-hour / ISO.
 */
export const TIME_FORMAT = 'hh:mm a'; // "03:49 PM"
export const TIME_WITH_SECONDS_FORMAT = 'hh:mm:ss a'; // "03:49:32 PM"
export const DATE_TIME_FULL_FORMAT = `MMM d, yyyy, ${TIME_WITH_SECONDS_FORMAT}`; // "Dec 1, 2026, 03:49:32 PM"

const pad = (n: number): string => String(n).padStart(2, '0');

/** Wall-clock "18:00" / "18:00:00" (org office hours) → "06:00 PM". */
export function formatTimeOfDay(time: string): string {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return `${pad(h % 12 || 12)}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** 27000 → "7h 30m", 45 → "0m", 3600 → "1h 0m". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** 27015 → "07:30:15" (timer display). */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
}

/** 27000 → "7:30" (timesheet grid cell). */
export function formatHoursMinutes(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}`;
}

/** 27000 → 7.5 (decimal hours, rounded to 2 places). */
export function secondsToHours(totalSeconds: number): number {
  return Math.round((totalSeconds / 3600) * 100) / 100;
}

export function hoursToSeconds(hours: number): number {
  return Math.round(hours * 3600);
}

/**
 * Parse user input into seconds. Accepts:
 *   "7:30" | "7h 30m" | "7h" | "30m" | "7.5" (hours)
 * Returns null for invalid / negative input.
 */
export function parseDurationInput(input: string): number | null {
  const value = input.trim().toLowerCase();
  if (!value) return null;

  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(value);
  if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60;

  const hm = /^(?:(\d{1,3})\s*h)?\s*(?:(\d{1,4})\s*m)?$/.exec(value);
  if (hm && (hm[1] !== undefined || hm[2] !== undefined)) {
    return Number(hm[1] ?? 0) * 3600 + Number(hm[2] ?? 0) * 60;
  }

  if (/^\d{1,3}(\.\d+)?$/.test(value)) return hoursToSeconds(Number(value));

  return null;
}

/** Whole seconds between two instants (never negative). */
export function secondsBetween(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 1000));
}
