import { describe, expect, it } from 'vitest';

import { DATE_TIME_FULL_FORMAT, formatTimeOfDay, TIME_FORMAT, TIME_WITH_SECONDS_FORMAT } from './time';
import { formatIsoInTZ } from './week';

describe('12-hour display formats', () => {
  const TZ = 'Asia/Karachi'; // UTC+5

  it('shows zero-padded 12-hour times with AM/PM in the user timezone', () => {
    expect(formatIsoInTZ('2026-12-01T10:49:32Z', TZ, TIME_WITH_SECONDS_FORMAT)).toBe('03:49:32 PM');
    expect(formatIsoInTZ('2026-12-01T10:49:32Z', TZ, TIME_FORMAT)).toBe('03:49 PM');
    expect(formatIsoInTZ('2026-12-01T10:49:32Z', TZ, DATE_TIME_FULL_FORMAT)).toBe('Dec 1, 2026, 03:49:32 PM');
  });

  it('shows midnight as 12 AM and noon as 12 PM', () => {
    expect(formatIsoInTZ('2026-12-01T19:05:00Z', TZ, TIME_FORMAT)).toBe('12:05 AM');
    expect(formatIsoInTZ('2026-12-01T07:05:00Z', TZ, TIME_FORMAT)).toBe('12:05 PM');
  });
});

describe('formatTimeOfDay', () => {
  it.each([
    ['00:00', '12:00 AM'],
    ['09:05', '09:05 AM'],
    ['11:59', '11:59 AM'],
    ['12:00', '12:00 PM'],
    ['18:00:00', '06:00 PM'],
    ['23:59', '11:59 PM'],
  ])('%s → %s', (input, expected) => {
    expect(formatTimeOfDay(input)).toBe(expected);
  });
});
