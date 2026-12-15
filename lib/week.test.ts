import { describe, expect, it } from 'vitest';

import { DATE_TIME_FULL_FORMAT, TIME_FORMAT } from './time';
import {
  addDaysToDateKey,
  dateKeyToUTC,
  formatInTZ,
  formatIsoInTZ,
  getWeekRange,
  getWeekStart,
  getWeekDateKeys,
  getWeekStartDateKey,
  getWeekStartForDateKey,
  isDateKey,
  isValidTimeZone,
  isWeekStartKey,
  todayDateKey,
  toDateKey,
  toUTC,
} from './week';

const iso = (d: Date) => d.toISOString();

describe('getWeekStart', () => {
  it('returns Monday 00:00 local as a UTC instant (Asia/Karachi, UTC+5)', () => {
    // Wed 2026-12-02 15:00 PKT
    const d = new Date('2026-12-02T10:00:00Z');
    expect(iso(getWeekStart(d, 'Asia/Karachi'))).toBe('2026-11-29T19:00:00.000Z');
  });

  it('uses the user-local day, not the UTC day, near midnight', () => {
    // Sun 2026-11-29 20:00 UTC = Mon 2026-11-30 01:00 in Karachi
    const d = new Date('2026-11-29T20:00:00Z');
    expect(getWeekStartDateKey(d, 'Asia/Karachi')).toBe('2026-11-30');
    expect(getWeekStartDateKey(d, 'UTC')).toBe('2026-11-23');
  });

  it('treats Sunday as the end of the week (Monday start)', () => {
    // Sun 2026-12-06 23:30 PKT
    const d = new Date('2026-12-06T18:30:00Z');
    expect(getWeekStartDateKey(d, 'Asia/Karachi')).toBe('2026-11-30');
  });

  it('returns the same instant when already at Monday 00:00 local', () => {
    const monday = new Date('2026-11-29T19:00:00Z'); // Mon 00:00 PKT
    expect(iso(getWeekStart(monday, 'Asia/Karachi'))).toBe(iso(monday));
  });

  it('handles negative offsets (America/Los_Angeles)', () => {
    // Mon 2026-11-30 07:00 UTC = Sun 2026-11-29 23:00 PST → previous week
    const d = new Date('2026-11-30T07:00:00Z');
    expect(getWeekStartDateKey(d, 'America/Los_Angeles')).toBe('2026-11-23');
    expect(iso(getWeekStart(d, 'America/Los_Angeles'))).toBe('2026-11-23T08:00:00.000Z');
  });

  it('handles half-hour offsets (Asia/Kolkata, UTC+5:30)', () => {
    const d = new Date('2026-11-29T18:45:00Z'); // Mon 00:15 IST
    expect(iso(getWeekStart(d, 'Asia/Kolkata'))).toBe('2026-11-29T18:30:00.000Z');
  });

  it('handles positive offsets across the date line (Pacific/Auckland)', () => {
    // Sun 2026-11-29 12:00 UTC = Mon 2026-11-30 01:00 NZDT (UTC+13)
    const d = new Date('2026-11-29T12:00:00Z');
    expect(getWeekStartDateKey(d, 'Pacific/Auckland')).toBe('2026-11-30');
    expect(iso(getWeekStart(d, 'Pacific/Auckland'))).toBe('2026-11-29T11:00:00.000Z');
  });
});

describe('getWeekRange (DST)', () => {
  it('spans 7×24h in a zone without DST', () => {
    const start = getWeekStart(new Date('2026-12-02T10:00:00Z'), 'Asia/Karachi');
    const { from, to } = getWeekRange(start, 'Asia/Karachi');
    expect(iso(from)).toBe('2026-11-29T19:00:00.000Z');
    expect(iso(to)).toBe('2026-12-06T19:00:00.000Z');
    expect(to.getTime() - from.getTime()).toBe(7 * 24 * 3600 * 1000);
  });

  it('is 167h on the US spring-forward week (America/New_York, 2026-03-08)', () => {
    const start = getWeekStart(new Date('2026-03-05T12:00:00Z'), 'America/New_York');
    const { from, to } = getWeekRange(start, 'America/New_York');
    expect(iso(from)).toBe('2026-03-02T05:00:00.000Z'); // EST
    expect(iso(to)).toBe('2026-03-09T04:00:00.000Z'); // EDT
    expect((to.getTime() - from.getTime()) / 3_600_000).toBe(167);
  });

  it('is 169h on the US fall-back week (America/New_York, 2026-11-01)', () => {
    const start = getWeekStart(new Date('2026-10-28T12:00:00Z'), 'America/New_York');
    const { from, to } = getWeekRange(start, 'America/New_York');
    expect(iso(from)).toBe('2026-10-26T04:00:00.000Z'); // EDT
    expect(iso(to)).toBe('2026-11-02T05:00:00.000Z'); // EST
    expect((to.getTime() - from.getTime()) / 3_600_000).toBe(169);
  });

  it('handles EU DST (Europe/London, 2026-03-29)', () => {
    const start = getWeekStart(new Date('2026-03-25T12:00:00Z'), 'Europe/London');
    const { from, to } = getWeekRange(start, 'Europe/London');
    expect(iso(from)).toBe('2026-03-23T00:00:00.000Z'); // GMT
    expect(iso(to)).toBe('2026-03-29T23:00:00.000Z'); // BST
  });

  it('chains: the next week starts where the previous range ends', () => {
    const tz = 'America/New_York';
    const w1 = getWeekStart(new Date('2026-03-05T12:00:00Z'), tz);
    const { to } = getWeekRange(w1, tz);
    expect(iso(getWeekStart(to, tz))).toBe(iso(to));
  });
});

describe('date key helpers', () => {
  it('toDateKey returns the user-local calendar date', () => {
    const d = new Date('2026-11-30T20:00:00Z');
    expect(toDateKey(d, 'Asia/Karachi')).toBe('2026-12-01');
    expect(toDateKey(d, 'America/New_York')).toBe('2026-11-30');
  });

  it('dateKeyToUTC is local midnight', () => {
    expect(iso(dateKeyToUTC('2026-12-01', 'Asia/Karachi'))).toBe('2026-11-30T19:00:00.000Z');
  });

  it('toUTC interprets wall-clock fields in the zone', () => {
    // With TZ=UTC, this Date's wall clock is 2026-12-01 09:00
    const wall = new Date('2026-12-01T09:00:00Z');
    expect(iso(toUTC(wall, 'Asia/Karachi'))).toBe('2026-12-01T04:00:00.000Z');
  });

  it('formatInTZ formats in the target zone', () => {
    const d = new Date('2026-12-01T04:00:00Z');
    expect(formatInTZ(d, 'Asia/Karachi', 'yyyy-MM-dd HH:mm')).toBe('2026-12-01 09:00');
  });

  it('formatIsoInTZ shows the zone wall clock, not the runtime (UTC) one', () => {
    expect(formatIsoInTZ('2026-12-01T04:00:00.000Z', 'Asia/Karachi', DATE_TIME_FULL_FORMAT)).toBe('Dec 1, 2026, 09:00:00 AM');
    // 20:30 UTC is already the next calendar day in Karachi.
    expect(formatIsoInTZ('2026-12-01T20:30:00.000Z', 'Asia/Karachi', `MMM d, ${TIME_FORMAT}`)).toBe('Dec 2, 01:30 AM');
    expect(formatIsoInTZ('2026-12-01T20:30:00.000Z', 'America/New_York', `MMM d, ${TIME_FORMAT}`)).toBe('Dec 1, 03:30 PM');
  });

  it('isValidTimeZone', () => {
    expect(isValidTimeZone('Asia/Karachi')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('date-key arithmetic', () => {
  it('isDateKey accepts real dates only', () => {
    expect(isDateKey('2026-12-01')).toBe(true);
    expect(isDateKey('2028-02-29')).toBe(true);
    expect(isDateKey('2026-02-29')).toBe(false);
    expect(isDateKey('2026-13-01')).toBe(false);
    expect(isDateKey('2026-1-01')).toBe(false);
  });

  it('getWeekStartForDateKey snaps to Monday, independent of server TZ', () => {
    expect(getWeekStartForDateKey('2026-12-01')).toBe('2026-11-30'); // Tue
    expect(getWeekStartForDateKey('2026-11-30')).toBe('2026-11-30'); // Mon
    expect(getWeekStartForDateKey('2026-12-06')).toBe('2026-11-30'); // Sun
    expect(getWeekStartForDateKey('2026-03-08')).toBe('2026-03-02'); // US DST day
    expect(getWeekStartForDateKey('2026-10-25')).toBe('2026-10-19'); // EU DST end
  });

  it('isWeekStartKey only for Mondays', () => {
    expect(isWeekStartKey('2026-11-30')).toBe(true);
    expect(isWeekStartKey('2026-12-01')).toBe(false);
    expect(isWeekStartKey('nope')).toBe(false);
  });

  it('addDaysToDateKey crosses months and years', () => {
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDateKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysToDateKey('2026-11-30', -7)).toBe('2026-11-23');
  });

  it('getWeekDateKeys returns Mon–Sun', () => {
    expect(getWeekDateKeys('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('todayDateKey is user-local', () => {
    const now = new Date('2026-12-01T20:00:00Z');
    expect(todayDateKey('Asia/Karachi', now)).toBe('2026-12-02');
    expect(todayDateKey('America/Los_Angeles', now)).toBe('2026-12-01');
  });
});
