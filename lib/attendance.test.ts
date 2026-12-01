import { describe, expect, it } from 'vitest';

import {
  buildCalendarDays,
  computeClockInStatus,
  computeClockOutStatus,
  computeEarlyMinutes,
  computeWorkedSeconds,
  expectedWorkSeconds,
  findHoliday,
  isWorkingDay,
  lunchDeductionSeconds,
  monthRange,
  shiftMonth,
  wallClockToUTC,
  weekdayOfDateKey,
  type OfficeHours,
} from '@/lib/attendance';
import { attendanceCorrectionSchema, awayEntrySchema, awayQuerySchema } from '@/lib/validations/attendance';

const TZ = 'Asia/Karachi'; // UTC+5, no DST
const HOURS: OfficeHours = {
  officeStartTime: '09:00:00',
  officeEndTime: '18:00:00',
  gracePeriodMinutes: 15,
  lunchStartTime: '13:00:00',
  lunchEndTime: '14:00:00',
};
const DAY = '2026-12-01'; // Tuesday
const at = (hhmm: string, date = DAY) => wallClockToUTC(date, hhmm, TZ);
const WORKDAY = { isWorkingDay: true, isHoliday: false };

describe('wallClockToUTC', () => {
  it('interprets office time in the user timezone', () => {
    expect(at('09:00').toISOString()).toBe('2026-12-01T04:00:00.000Z');
  });
});

describe('working days', () => {
  it('uses 0=Sun..6=Sat independent of server TZ', () => {
    expect(weekdayOfDateKey('2026-12-01')).toBe(2);
    expect(weekdayOfDateKey('2026-12-06')).toBe(0);
    expect(isWorkingDay('2026-12-05', [1, 2, 3, 4, 5])).toBe(false);
    expect(isWorkingDay('2026-12-05', [1, 2, 3, 4, 5, 6])).toBe(true);
  });
});

describe('computeClockInStatus', () => {
  it('is present within the grace period (inclusive)', () => {
    expect(computeClockInStatus(at('09:15'), DAY, TZ, HOURS, WORKDAY)).toEqual({
      status: 'present',
      lateMinutes: 0,
    });
  });
  it('is late after grace; late minutes count from office start', () => {
    expect(computeClockInStatus(at('09:16'), DAY, TZ, HOURS, WORKDAY)).toEqual({
      status: 'late',
      lateMinutes: 16,
    });
  });
  it('is never late on weekends or holidays', () => {
    expect(
      computeClockInStatus(at('11:00'), DAY, TZ, HOURS, { isWorkingDay: false, isHoliday: false }).status,
    ).toBe('present');
    expect(
      computeClockInStatus(at('11:00'), DAY, TZ, HOURS, { isWorkingDay: true, isHoliday: true }).status,
    ).toBe('present');
  });
});

describe('lunch deduction', () => {
  it('deducts the full lunch when the shift covers the window', () => {
    expect(lunchDeductionSeconds(at('09:00'), at('18:00'), DAY, TZ, HOURS)).toBe(3600);
    expect(computeWorkedSeconds(at('09:00'), at('18:00'), DAY, TZ, HOURS)).toBe(8 * 3600);
  });
  it('does not deduct when the window is only partly covered', () => {
    expect(lunchDeductionSeconds(at('13:30'), at('18:00'), DAY, TZ, HOURS)).toBe(0);
    expect(lunchDeductionSeconds(at('09:00'), at('13:30'), DAY, TZ, HOURS)).toBe(0);
    expect(computeWorkedSeconds(at('09:00'), at('13:30'), DAY, TZ, HOURS)).toBe(4.5 * 3600);
  });
  it('requires strictly before start and strictly after end', () => {
    expect(lunchDeductionSeconds(at('13:00'), at('18:00'), DAY, TZ, HOURS)).toBe(0);
    expect(lunchDeductionSeconds(at('09:00'), at('14:00'), DAY, TZ, HOURS)).toBe(0);
  });
});

describe('clock-out status', () => {
  const expected = expectedWorkSeconds(HOURS);
  it('expected = office span − lunch', () => expect(expected).toBe(8 * 3600));
  it('half day when under half the expected hours', () => {
    expect(computeClockOutStatus('present', 3 * 3600, expected, WORKDAY)).toBe('half_day');
    expect(computeClockOutStatus('late', 4 * 3600, expected, WORKDAY)).toBe('late');
  });
  it('never half day on weekends', () => {
    expect(
      computeClockOutStatus('present', 3600, expected, { isWorkingDay: false, isHoliday: false }),
    ).toBe('present');
  });
  it('early minutes before office end', () => {
    expect(computeEarlyMinutes(at('17:30'), DAY, TZ, HOURS, true)).toBe(30);
    expect(computeEarlyMinutes(at('18:30'), DAY, TZ, HOURS, true)).toBe(0);
  });
});

describe('holidays', () => {
  const list = [
    { date: '2025-08-14', name: 'Independence Day', isRecurringYearly: true },
    { date: '2026-12-25', name: 'Quaid Day', isRecurringYearly: false },
  ];
  it('matches exact and recurring dates', () => {
    expect(findHoliday('2026-12-25', list)?.name).toBe('Quaid Day');
    expect(findHoliday('2027-08-14', list)?.name).toBe('Independence Day');
    expect(findHoliday('2027-12-25', list)).toBeUndefined();
  });
  it('recurring holidays do not apply before their first year', () => {
    expect(findHoliday('2024-08-14', list)).toBeUndefined();
  });
});

describe('months', () => {
  it('monthRange handles month lengths and leap years', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
  it('shiftMonth crosses years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
});

describe('buildCalendarDays', () => {
  const days = buildCalendarDays({
    month: '2026-12',
    today: '2026-12-09',
    workingDays: [1, 2, 3, 4, 5],
    joinedDate: '2026-12-02',
    records: [
      { recordDate: '2026-12-03', status: 'late' as const },
      { recordDate: '2026-12-05', status: 'present' as const }, // worked a Saturday
    ],
    holidays: [{ date: '2026-12-08', name: 'Founders Day', isRecurringYearly: false }],
  });
  const status = (d: string) => days.find((x) => x.date === d)?.status;

  it('covers the whole month', () => expect(days).toHaveLength(31));
  it('stored record wins', () => {
    expect(status('2026-12-03')).toBe('late');
    expect(status('2026-12-05')).toBe('present');
  });
  it('fills holiday, weekend, computed absent, pending today, future', () => {
    expect(status('2026-12-08')).toBe('holiday');
    expect(status('2026-12-06')).toBe('weekend');
    expect(status('2026-12-04')).toBe('absent');
    expect(status('2026-12-09')).toBe('pending');
    expect(status('2026-12-10')).toBeNull();
  });
  it('no absence before the user joined', () => {
    expect(status('2026-12-01')).toBeNull();
  });
});

describe('attendance validation', () => {
  const base = {
    entryDate: DAY,
    startTime: '2026-12-01T08:00:00.000Z',
    endTime: '2026-12-01T08:30:00.000Z',
    reason: 'break',
  };
  it('accepts a valid away entry and rejects end ≤ start', () => {
    expect(awayEntrySchema.safeParse(base).success).toBe(true);
    expect(awayEntrySchema.safeParse({ ...base, endTime: base.startTime }).success).toBe(false);
    expect(awayEntrySchema.safeParse({ ...base, reason: 'nap' }).success).toBe(false);
  });
  it('away query needs date xor a bounded range', () => {
    expect(awayQuerySchema.safeParse({ date: DAY }).success).toBe(true);
    expect(awayQuerySchema.safeParse({ from: '2026-11-01', to: DAY }).success).toBe(true);
    expect(awayQuerySchema.safeParse({}).success).toBe(false);
    expect(awayQuerySchema.safeParse({ date: DAY, from: DAY, to: DAY }).success).toBe(false);
    expect(awayQuerySchema.safeParse({ from: '2026-01-01', to: DAY }).success).toBe(false);
  });
  it('correction rules', () => {
    const c = {
      userId: 'user_1',
      date: DAY,
      clockInAt: '2026-12-01T04:00:00.000Z',
      clockOutAt: '2026-12-01T13:00:00.000Z',
      status: 'present',
    };
    expect(attendanceCorrectionSchema.safeParse(c).success).toBe(true);
    expect(attendanceCorrectionSchema.safeParse({ ...c, status: 'weekend' }).success).toBe(false);
    expect(attendanceCorrectionSchema.safeParse({ ...c, status: 'absent' }).success).toBe(false);
    expect(
      attendanceCorrectionSchema.safeParse({ ...c, clockOutAt: '2026-12-01T03:00:00.000Z' }).success,
    ).toBe(false);
    expect(
      attendanceCorrectionSchema.safeParse({ ...c, status: 'absent', clockInAt: null, clockOutAt: null })
        .success,
    ).toBe(true);
  });
});
