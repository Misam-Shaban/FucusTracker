/**
 * Duration formatting / parsing helpers. All durations are integer seconds.
 */

const pad = (n: number): string => String(n).padStart(2, '0');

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
