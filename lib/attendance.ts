import { fromZonedTime } from 'date-fns-tz';

import type { AttendanceStatus } from '@/lib/db/schema';
import { secondsBetween } from '@/lib/time';
import { addDaysToDateKey, dateKeyToUTC, isDateKey } from '@/lib/week';

/**
 * Attendance rules (modules/attendance.md §3, §8). Pure functions: no DB, no
 * clock — callers pass `now`. Office hours are org-level wall-clock times
 * interpreted in the *user's* timezone, on the user-local `record_date`.
 */

/** Org settings the rules need (subset of `organizations`). `HH:mm[:ss]` strings. */
export type OfficeHours = {
  officeStartTime: string;
  officeEndTime: string;
  gracePeriodMinutes: number;
  lunchStartTime: string;
  lunchEndTime: string;
};

export const DEFAULT_WORKING_DAYS: readonly number[] = [1, 2, 3, 4, 5];

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

/** "09:30" / "09:30:00" → seconds since midnight. Throws on malformed input. */
export function timeOfDayToSeconds(time: string): number {
  const m = TIME_RE.exec(time);
  if (!m) throw new Error(`Invalid time of day: ${time}`);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
}

/** "09:00:00" → "09:00". */
export function shortTime(time: string): string {
  return time.slice(0, 5);
}

/** The UTC instant of wall-clock `time` on calendar day `dateKey` in `tz`. */
export function wallClockToUTC(dateKey: string, time: string, tz: string): Date {
  const t = time.length === 5 ? `${time}:00` : time;
  return fromZonedTime(`${dateKey}T${t}`, tz);
}

/** 0 = Sunday … 6 = Saturday, for a calendar date key (TZ-independent). */
export function weekdayOfDateKey(dateKey: string): number {
  return dateKeyToUTC(dateKey, 'UTC').getUTCDay();
}

export function isWorkingDay(dateKey: string, workingDays: readonly number[]): boolean {
  return workingDays.includes(weekdayOfDateKey(dateKey));
}

// ─── Clock-in: late ─────────────────────────────────────────────────────────

/**
 * `late` if clock-in is after office start + grace (modules/attendance.md §6).
 * `lateMinutes` counts from office start (not from the end of grace), rounded down.
 * Non-working days / holidays are never late (§8 rules 2–3).
 */
export function computeClockInStatus(
  clockInAt: Date,
  dateKey: string,
  tz: string,
  hours: Pick<OfficeHours, 'officeStartTime' | 'gracePeriodMinutes'>,
  opts: { isWorkingDay: boolean; isHoliday: boolean },
): { status: 'present' | 'late'; lateMinutes: number } {
  if (!opts.isWorkingDay || opts.isHoliday) return { status: 'present', lateMinutes: 0 };
  const officeStart = wallClockToUTC(dateKey, hours.officeStartTime, tz);
  const graceEnd = officeStart.getTime() + hours.gracePeriodMinutes * 60_000;
  if (clockInAt.getTime() <= graceEnd) return { status: 'present', lateMinutes: 0 };
  return {
    status: 'late',
    lateMinutes: Math.floor((clockInAt.getTime() - officeStart.getTime()) / 60_000),
  };
}

// ─── Clock-out: worked time ─────────────────────────────────────────────────

/** Lunch window length in seconds (0 if misconfigured, e.g. end ≤ start). */
export function lunchDurationSeconds(hours: Pick<OfficeHours, 'lunchStartTime' | 'lunchEndTime'>) {
  return Math.max(
    0,
    timeOfDayToSeconds(hours.lunchEndTime) - timeOfDayToSeconds(hours.lunchStartTime),
  );
}

/**
 * Lunch auto-deduction (§3): only when the shift fully covers the lunch window
 * (clock_in < lunch_start AND clock_out > lunch_end). A partial overlap is not
 * deducted (§9 "Lunch not taken (short day)").
 */
export function lunchDeductionSeconds(
  clockInAt: Date,
  clockOutAt: Date,
  dateKey: string,
  tz: string,
  hours: Pick<OfficeHours, 'lunchStartTime' | 'lunchEndTime'>,
): number {
  const duration = lunchDurationSeconds(hours);
  if (duration === 0) return 0;
  const lunchStart = wallClockToUTC(dateKey, hours.lunchStartTime, tz);
  const lunchEnd = wallClockToUTC(dateKey, hours.lunchEndTime, tz);
  return clockInAt < lunchStart && clockOutAt > lunchEnd ? duration : 0;
}

/** Net worked seconds = (clock_out − clock_in) − lunch (if covered). Never negative. */
export function computeWorkedSeconds(
  clockInAt: Date,
  clockOutAt: Date,
  dateKey: string,
  tz: string,
  hours: Pick<OfficeHours, 'lunchStartTime' | 'lunchEndTime'>,
): number {
  const gross = secondsBetween(clockInAt, clockOutAt);
  return Math.max(0, gross - lunchDeductionSeconds(clockInAt, clockOutAt, dateKey, tz, hours));
}

/** Expected daily work = office span − lunch (e.g. 09–18 with 1h lunch → 8h). */
export function expectedWorkSeconds(hours: OfficeHours): number {
  const span = timeOfDayToSeconds(hours.officeEndTime) - timeOfDayToSeconds(hours.officeStartTime);
  return Math.max(0, span - lunchDurationSeconds(hours));
}

/**
 * Final status at clock-out (§8 Clock-Out rule 3): `half_day` if net worked is
 * under half the expected hours on a working day; otherwise keep the clock-in status.
 */
export function computeClockOutStatus(
  clockInStatus: AttendanceStatus,
  workedSeconds: number,
  expectedSeconds: number,
  opts: { isWorkingDay: boolean; isHoliday: boolean },
): AttendanceStatus {
  if (!opts.isWorkingDay || opts.isHoliday || expectedSeconds === 0) return clockInStatus;
  return workedSeconds < expectedSeconds / 2 ? 'half_day' : clockInStatus;
}

/** Minutes left before office end (0 if they stayed). Non-working days → 0. */
export function computeEarlyMinutes(
  clockOutAt: Date,
  dateKey: string,
  tz: string,
  hours: Pick<OfficeHours, 'officeEndTime'>,
  isWorkingDay: boolean,
): number {
  if (!isWorkingDay) return 0;
  const officeEnd = wallClockToUTC(dateKey, hours.officeEndTime, tz);
  return Math.max(0, Math.floor((officeEnd.getTime() - clockOutAt.getTime()) / 60_000));
}

// ─── Holidays ───────────────────────────────────────────────────────────────

export type HolidayLike = { date: string; name: string; isRecurringYearly: boolean };

/** Holiday falling on `dateKey` (exact date, or same MM-dd for recurring ones). */
export function findHoliday<T extends HolidayLike>(
  dateKey: string,
  list: readonly T[],
): T | undefined {
  const md = dateKey.slice(5);
  return (
    list.find((h) => h.date === dateKey) ??
    list.find((h) => h.isRecurringYearly && h.date.slice(5) === md && h.date <= dateKey)
  );
}

// ─── Month / calendar ───────────────────────────────────────────────────────

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(key: string): boolean {
  return MONTH_RE.test(key);
}

/** First and last calendar date of `YYYY-MM`. */
export function monthRange(month: string): { from: string; to: string } {
  if (!isMonthKey(month)) throw new Error(`Invalid month: ${month}`);
  const from = `${month}-01`;
  const [y, m] = month.split('-').map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { from, to: addDaysToDateKey(next, -1) };
}

/** `YYYY-MM` shifted by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/** All date keys from `from` to `to` inclusive. */
export function dateKeysBetween(from: string, to: string): string[] {
  if (!isDateKey(from) || !isDateKey(to) || from > to) return [];
  const out: string[] = [];
  for (let d = from; d <= to; d = addDaysToDateKey(d, 1)) out.push(d);
  return out;
}

/** Display status of a calendar cell. `pending` = today, working day, not yet clocked in. */
export type CalendarDayStatus = AttendanceStatus | 'pending' | null;

export type CalendarRecordLike = {
  recordDate: string;
  status: AttendanceStatus;
};

export type ComputedDay<R> = {
  date: string;
  status: CalendarDayStatus;
  isWorkingDay: boolean;
  holiday: HolidayLike | null;
  record: R | null;
};

/**
 * Fill a month (§8 Calendar Computation):
 * stored record wins → holiday → weekend → past working day = absent (computed,
 * not stored) → today = pending → future / before the user joined = no status.
 */
export function buildCalendarDays<R extends CalendarRecordLike>(input: {
  month: string;
  today: string;
  workingDays: readonly number[];
  records: readonly R[];
  holidays: readonly HolidayLike[];
  /** User-local date the user joined; earlier days get no status. */
  joinedDate?: string | null;
}): ComputedDay<R>[] {
  const { from, to } = monthRange(input.month);
  const byDate = new Map(input.records.map((r) => [r.recordDate, r]));
  return dateKeysBetween(from, to).map((date) => {
    const record = byDate.get(date) ?? null;
    const holiday = findHoliday(date, input.holidays) ?? null;
    const working = isWorkingDay(date, input.workingDays);
    let status: CalendarDayStatus;
    if (record) status = record.status;
    else if (holiday) status = 'holiday';
    else if (!working) status = 'weekend';
    else if (date > input.today) status = null;
    else if (input.joinedDate && date < input.joinedDate) status = null;
    else if (date === input.today) status = 'pending';
    else status = 'absent';
    return {
      date,
      status,
      isWorkingDay: working,
      holiday: holiday
        ? { date: holiday.date, name: holiday.name, isRecurringYearly: holiday.isRecurringYearly }
        : null,
      record,
    };
  });
}
