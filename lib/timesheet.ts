import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

import type { TimesheetStatus } from '@/lib/db/schema/time';
import {
  addDaysToDateKey,
  getWeekDateKeys,
  getWeekStartDateKey,
  getWeekStartForDateKey,
  todayDateKey,
  toDateKey,
} from '@/lib/week';
import { parseDurationInput } from '@/lib/time';

/**
 * Pure TimeSheet rules (modules/timesheet.md §8–9). No DB, no `server-only`:
 * shared by Server Actions, Route Handlers, client components and unit tests.
 */

export const DAILY_OVERTIME_SECONDS = 8 * 3600;
export const DEFAULT_WEEKLY_CAPACITY_HOURS = 40;
export const MAX_ENTRY_SECONDS = 24 * 3600;
/** Timer stops shorter than this prompt the user to keep or discard. */
export const MIN_TIMER_SECONDS = 60;
/** Entries may not be older than the current week minus this many weeks. */
export const MAX_ENTRY_AGE_WEEKS = 8;

/** Statuses in which the owner (employee) may still change entries / submit. */
export const EDITABLE_STATUSES: readonly TimesheetStatus[] = ['draft', 'rejected'];

export function isEditableStatus(status: TimesheetStatus): boolean {
  return EDITABLE_STATUSES.includes(status);
}

// ─── Overlap ────────────────────────────────────────────────────────────────

export type Interval = { start: Date; end: Date };

/** Half-open overlap: [a.start, a.end) ∩ [b.start, b.end) ≠ ∅. Touching ends is fine. */
export function intervalsOverlap(a: Interval, b: Interval): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

export type OverlapCandidate = {
  id: string;
  startTime: Date | null;
  endTime: Date | null;
};

/**
 * First existing entry whose time range overlaps `range`, ignoring `excludeId`
 * (the entry being edited). Duration-only entries (no start) never overlap. A
 * running timer (start, no end) occupies [start, now).
 */
export function findOverlap<T extends OverlapCandidate>(
  range: Interval,
  existing: readonly T[],
  { excludeId, now = new Date() }: { excludeId?: string; now?: Date } = {},
): T | undefined {
  return existing.find((e) => {
    if (e.id === excludeId || !e.startTime) return false;
    const end = e.endTime ?? now;
    return intervalsOverlap(range, { start: e.startTime, end });
  });
}

/**
 * entry_date window to scan for overlaps. Entries may cross midnight, so a
 * neighbour on the previous / next date can still overlap.
 */
export function overlapScanDates(entryDate: string): { from: string; to: string } {
  return { from: addDaysToDateKey(entryDate, -1), to: addDaysToDateKey(entryDate, 1) };
}

// ─── Timing ─────────────────────────────────────────────────────────────────

export type EntryTimingInput = {
  startTime: string | null;
  endTime: string | null;
  durationSeconds: number | null;
};

export type EntryTiming = { startTime: Date | null; endTime: Date | null; durationSeconds: number };

/** start+end → computed duration (wins over any given duration); otherwise the duration. */
export function resolveEntryTiming(input: EntryTimingInput): EntryTiming {
  if (input.startTime && input.endTime) {
    const startTime = new Date(input.startTime);
    const endTime = new Date(input.endTime);
    return {
      startTime,
      endTime,
      durationSeconds: Math.floor((endTime.getTime() - startTime.getTime()) / 1000),
    };
  }
  return { startTime: null, endTime: null, durationSeconds: input.durationSeconds ?? 0 };
}

/**
 * Server-side date rules that depend on "now" and the user's timezone.
 * Returns an error message, or null when the date is acceptable.
 */
export function validateEntryDate(
  entryDate: string,
  startTime: Date | null,
  tz: string,
  now: Date = new Date(),
): string | null {
  if (entryDate > todayDateKey(tz, now)) return 'Entry date cannot be in the future';
  const oldest = addDaysToDateKey(getWeekStartDateKey(now, tz), -7 * MAX_ENTRY_AGE_WEEKS);
  if (entryDate < oldest) {
    return `Entries older than ${MAX_ENTRY_AGE_WEEKS} weeks cannot be added or changed`;
  }
  if (startTime && toDateKey(startTime, tz) !== entryDate) {
    return 'Start time must fall on the entry date';
  }
  return null;
}

/**
 * A start/end range whose wall-clock times are equal in `tz` (e.g. 09:00 → 09:00
 * next day) is a zero-length entry typed by mistake, not a 24h shift — reject it.
 * Checked in the owner's timezone so DST days (23h/25h) are caught too.
 */
export function validateEntryRange(
  startTime: Date | null,
  endTime: Date | null,
  tz: string,
): string | null {
  if (!startTime || !endTime) return null;
  if (formatInTimeZone(startTime, tz, 'HH:mm') === formatInTimeZone(endTime, tz, 'HH:mm')) {
    return 'End time must be after start time';
  }
  return null;
}

/** week_start_date for an entry on `entryDate` (user-local calendar date). */
export const weekStartForEntryDate = getWeekStartForDateKey;

// ─── Weekly grid aggregation ────────────────────────────────────────────────

export type GridEntry = {
  id: string;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  entryDate: string;
  startTime: string | null;
  endTime: string | null;
  durationSeconds: number;
  isIdle: boolean;
};

export type WeekGridRow = {
  /** projectId, or `none` for entries without a project. */
  key: string;
  projectId: string | null;
  projectName: string;
  projectColor: string;
  /** Seconds per day, Mon–Sun. */
  days: number[];
  total: number;
  /** Entry count per day, Mon–Sun. */
  counts: number[];
};

export type WeekGrid = {
  dates: string[];
  rows: WeekGridRow[];
  dailyTotals: number[];
  weekTotal: number;
  idleSeconds: number;
  idleCount: number;
};

/** A running timer has a start but no end. Its length isn't final, so it isn't counted. */
export function isRunningEntry(e: {
  startTime: Date | string | null;
  endTime: Date | string | null;
}): boolean {
  return e.startTime !== null && e.endTime === null;
}

/**
 * Rows = projects, cols = Mon–Sun. Idle entries and running timers are left out
 * of the totals (idle entries count only after they are converted).
 */
export function buildWeekGrid(entries: readonly GridEntry[], weekStart: string): WeekGrid {
  const dates = getWeekDateKeys(weekStart);
  const dayIndex = new Map(dates.map((d, i) => [d, i]));
  const rows = new Map<string, WeekGridRow>();
  const dailyTotals = Array<number>(7).fill(0);
  let idleSeconds = 0;
  let idleCount = 0;

  for (const e of entries) {
    const i = dayIndex.get(e.entryDate);
    if (i === undefined || isRunningEntry(e)) continue;
    if (e.isIdle) {
      idleSeconds += e.durationSeconds;
      idleCount++;
      continue;
    }
    const key = e.projectId ?? 'none';
    let row = rows.get(key);
    if (!row) {
      row = {
        key,
        projectId: e.projectId,
        projectName: e.projectName ?? 'No project',
        projectColor: e.projectColor ?? '#94a3b8',
        days: Array<number>(7).fill(0),
        counts: Array<number>(7).fill(0),
        total: 0,
      };
      rows.set(key, row);
    }
    row.days[i] = (row.days[i] ?? 0) + e.durationSeconds;
    row.counts[i] = (row.counts[i] ?? 0) + 1;
    row.total += e.durationSeconds;
    dailyTotals[i] = (dailyTotals[i] ?? 0) + e.durationSeconds;
  }

  return {
    dates,
    rows: [...rows.values()].sort((a, b) => a.projectName.localeCompare(b.projectName)),
    dailyTotals,
    weekTotal: dailyTotals.reduce((a, b) => a + b, 0),
    idleSeconds,
    idleCount,
  };
}

// ─── Entry form → action payload ────────────────────────────────────────────

export type EntryFormValues = {
  /** '' = no project. */
  projectId: string;
  entryDate: string;
  timeMode: 'range' | 'duration';
  /** `HH:mm` wall-clock in the owner's timezone. */
  start: string;
  end: string;
  /** Free text: "7:30", "7h 30m", "7.5". */
  duration: string;
  description: string;
  isBillable: boolean;
};

export type EntryPayload = {
  projectId: string | null;
  entryDate: string;
  startTime: string | null;
  endTime: string | null;
  durationSeconds: number | null;
  description: string;
  isBillable: boolean;
};

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Convert form values to the Server Action payload. Wall-clock times are read in
 * `tz` (the entry owner's timezone, not the browser's). An end time before the
 * start means the entry crosses midnight, so it ends the next day; an end time
 * equal to the start is a zero-length entry and is rejected.
 */
export function buildEntryPayload(
  v: EntryFormValues,
  tz: string,
): { ok: true; payload: EntryPayload } | { ok: false; field: keyof EntryFormValues; message: string } {
  const base = {
    projectId: v.projectId || null,
    entryDate: v.entryDate,
    description: v.description.trim(),
    isBillable: v.isBillable,
  };
  if (v.timeMode === 'duration') {
    const seconds = parseDurationInput(v.duration);
    if (seconds === null || seconds <= 0) {
      return { ok: false, field: 'duration', message: 'Enter a duration like 1:30, 1h 30m or 1.5' };
    }
    if (seconds > MAX_ENTRY_SECONDS) {
      return { ok: false, field: 'duration', message: 'An entry cannot exceed 24 hours' };
    }
    return {
      ok: true,
      payload: { ...base, startTime: null, endTime: null, durationSeconds: seconds },
    };
  }
  if (!HHMM.test(v.start)) return { ok: false, field: 'start', message: 'Enter a start time' };
  if (!HHMM.test(v.end)) return { ok: false, field: 'end', message: 'Enter an end time' };
  if (v.end === v.start) {
    return { ok: false, field: 'end', message: 'End time must be after start time' };
  }
  const endDate = v.end < v.start ? addDaysToDateKey(v.entryDate, 1) : v.entryDate;
  const start = fromZonedTime(`${v.entryDate}T${v.start}:00`, tz);
  const end = fromZonedTime(`${endDate}T${v.end}:00`, tz);
  return {
    ok: true,
    payload: {
      ...base,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      durationSeconds: null,
    },
  };
}
