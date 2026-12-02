import { describe, expect, it } from 'vitest';

import {
  buildEntryPayload,
  validateEntryRange,
  buildWeekGrid,
  findOverlap,
  intervalsOverlap,
  overlapScanDates,
  resolveEntryTiming,
  validateEntryDate,
  weekStartForEntryDate,
  type EntryFormValues,
  type GridEntry,
} from './timesheet';

const T = (iso: string) => new Date(iso);
const range = (a: string, b: string) => ({ start: T(a), end: T(b) });

describe('intervalsOverlap', () => {
  it('detects partial, containing and identical overlaps', () => {
    const base = range('2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z');
    expect(intervalsOverlap(base, range('2026-12-01T09:30:00Z', '2026-12-01T10:30:00Z'))).toBe(true);
    expect(intervalsOverlap(base, range('2026-12-01T08:00:00Z', '2026-12-01T11:00:00Z'))).toBe(true);
    expect(intervalsOverlap(base, range('2026-12-01T09:15:00Z', '2026-12-01T09:45:00Z'))).toBe(true);
    expect(intervalsOverlap(base, base)).toBe(true);
  });

  it('allows back-to-back entries (touching ends)', () => {
    const base = range('2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z');
    expect(intervalsOverlap(base, range('2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z'))).toBe(false);
    expect(intervalsOverlap(base, range('2026-12-01T08:00:00Z', '2026-12-01T09:00:00Z'))).toBe(false);
  });
});

describe('findOverlap', () => {
  const existing = [
    { id: 'a', startTime: T('2026-12-01T09:00:00Z'), endTime: T('2026-12-01T10:00:00Z') },
    { id: 'dur', startTime: null, endTime: null }, // duration-only: never overlaps
    { id: 'b', startTime: T('2026-12-01T13:00:00Z'), endTime: T('2026-12-01T14:00:00Z') },
  ];

  it('returns the first conflicting entry', () => {
    expect(findOverlap(range('2026-12-01T09:30:00Z', '2026-12-01T13:30:00Z'), existing)?.id).toBe('a');
    expect(findOverlap(range('2026-12-01T13:59:00Z', '2026-12-01T15:00:00Z'), existing)?.id).toBe('b');
  });

  it('returns undefined in a gap', () => {
    expect(findOverlap(range('2026-12-01T10:00:00Z', '2026-12-01T13:00:00Z'), existing)).toBeUndefined();
  });

  it('ignores the entry being edited', () => {
    const r = range('2026-12-01T09:00:00Z', '2026-12-01T10:30:00Z');
    expect(findOverlap(r, existing, { excludeId: 'a' })).toBeUndefined();
  });

  it('treats a running timer as occupying [start, now)', () => {
    const running = [{ id: 't', startTime: T('2026-12-01T15:00:00Z'), endTime: null }];
    const now = T('2026-12-01T16:00:00Z');
    expect(findOverlap(range('2026-12-01T15:30:00Z', '2026-12-01T15:45:00Z'), running, { now })?.id).toBe('t');
    expect(findOverlap(range('2026-12-01T16:00:00Z', '2026-12-01T17:00:00Z'), running, { now })).toBeUndefined();
  });

  it('catches overlap with an entry that crossed midnight from the previous day', () => {
    const lateNight = [{ id: 'n', startTime: T('2026-11-30T23:00:00Z'), endTime: T('2026-12-01T01:00:00Z') }];
    expect(findOverlap(range('2026-12-01T00:30:00Z', '2026-12-01T02:00:00Z'), lateNight)?.id).toBe('n');
  });

  it('scan window covers neighbouring days', () => {
    expect(overlapScanDates('2026-12-01')).toEqual({ from: '2026-11-30', to: '2026-12-02' });
    expect(overlapScanDates('2026-03-01')).toEqual({ from: '2026-02-28', to: '2026-03-02' });
  });
});

describe('resolveEntryTiming', () => {
  it('computes duration from start/end (overrides a given duration)', () => {
    const r = resolveEntryTiming({
      startTime: '2026-12-01T09:00:00Z',
      endTime: '2026-12-01T10:30:00Z',
      durationSeconds: 5,
    });
    expect(r.durationSeconds).toBe(5400);
  });

  it('keeps duration-only entries without times', () => {
    expect(resolveEntryTiming({ startTime: null, endTime: null, durationSeconds: 1800 })).toEqual({
      startTime: null,
      endTime: null,
      durationSeconds: 1800,
    });
  });
});

describe('validateEntryDate', () => {
  // Tue 2026-12-01 10:00 UTC = 15:00 in Karachi.
  const now = T('2026-12-01T10:00:00Z');
  const tz = 'Asia/Karachi';

  it('accepts today and rejects the future (user-local)', () => {
    expect(validateEntryDate('2026-12-01', null, tz, now)).toBeNull();
    expect(validateEntryDate('2026-12-02', null, tz, now)).toMatch(/future/);
  });

  it('uses the user timezone for "today"', () => {
    // 20:00 UTC Dec 1 is already Dec 2 in Karachi.
    const late = T('2026-12-01T20:00:00Z');
    expect(validateEntryDate('2026-12-02', null, tz, late)).toBeNull();
    expect(validateEntryDate('2026-12-02', null, 'UTC', late)).toMatch(/future/);
  });

  it('rejects entries older than 8 weeks before the current week', () => {
    // Current week starts Mon 2026-11-30 → oldest allowed Mon 2026-10-05.
    expect(validateEntryDate('2026-10-05', null, tz, now)).toBeNull();
    expect(validateEntryDate('2026-10-04', null, tz, now)).toMatch(/8 weeks/);
  });

  it('requires the start time to fall on the entry date', () => {
    expect(validateEntryDate('2026-12-01', T('2026-12-01T04:00:00Z'), tz, now)).toBeNull();
    // 20:00 UTC Nov 30 = 01:00 Dec 1 in Karachi → entry date must be Dec 1.
    expect(validateEntryDate('2026-11-30', T('2026-11-30T20:00:00Z'), tz, now)).toMatch(/entry date/);
  });
});

describe('weekStartForEntryDate', () => {
  it('maps every day Mon–Sun to that Monday', () => {
    for (const d of ['2026-11-30', '2026-12-02', '2026-12-06']) {
      expect(weekStartForEntryDate(d)).toBe('2026-11-30');
    }
    expect(weekStartForEntryDate('2026-12-07')).toBe('2026-12-07');
  });

  it('handles year boundaries', () => {
    expect(weekStartForEntryDate('2027-01-01')).toBe('2026-12-28');
  });
});

describe('buildEntryPayload', () => {
  const base: EntryFormValues = {
    projectId: 'p1',
    entryDate: '2026-12-01',
    timeMode: 'range',
    start: '09:00',
    end: '17:30',
    duration: '',
    description: '  Work  ',
    isBillable: true,
  };

  it('converts wall-clock times in the owner timezone to UTC', () => {
    const r = buildEntryPayload(base, 'Asia/Karachi');
    expect(r.ok && r.payload).toMatchObject({
      startTime: '2026-12-01T04:00:00.000Z',
      endTime: '2026-12-01T12:30:00.000Z',
      durationSeconds: null,
      description: 'Work',
    });
  });

  it('end ≤ start crosses midnight into the next day', () => {
    const r = buildEntryPayload({ ...base, start: '23:00', end: '01:00' }, 'UTC');
    expect(r.ok && r.payload).toMatchObject({
      startTime: '2026-12-01T23:00:00.000Z',
      endTime: '2026-12-02T01:00:00.000Z',
    });
  });

  it('parses durations and maps empty project to null', () => {
    const r = buildEntryPayload({ ...base, projectId: '', timeMode: 'duration', duration: '1h 30m' }, 'UTC');
    expect(r.ok && r.payload).toMatchObject({ projectId: null, durationSeconds: 5400, startTime: null });
  });

  it('reports field errors', () => {
    expect(buildEntryPayload({ ...base, timeMode: 'duration', duration: 'abc' }, 'UTC')).toMatchObject({
      ok: false,
      field: 'duration',
    });
    expect(buildEntryPayload({ ...base, start: '' }, 'UTC')).toMatchObject({ ok: false, field: 'start' });
  });

  it('rejects end equal to start (TS-04) instead of treating it as a 24h overnight entry', () => {
    expect(buildEntryPayload({ ...base, start: '09:00', end: '09:00' }, 'UTC')).toEqual({
      ok: false,
      field: 'end',
      message: 'End time must be after start time',
    });
  });

  it('handles DST in the owner timezone (New York, 2026-03-08)', () => {
    const r = buildEntryPayload(
      { ...base, entryDate: '2026-03-08', start: '01:00', end: '04:00' },
      'America/New_York',
    );
    // 01:00 EST (UTC-5) → 04:00 EDT (UTC-4): 2 real hours.
    expect(r.ok && r.payload).toMatchObject({
      startTime: '2026-03-08T06:00:00.000Z',
      endTime: '2026-03-08T08:00:00.000Z',
    });
  });
});

describe('buildWeekGrid', () => {
  const e = (over: Partial<GridEntry>): GridEntry => ({
    id: Math.random().toString(36),
    projectId: 'p1',
    projectName: 'Alpha',
    projectColor: '#111111',
    entryDate: '2026-11-30',
    startTime: null,
    endTime: null,
    durationSeconds: 3600,
    isIdle: false,
    ...over,
  });

  it('sums by project × day and totals, excluding idle and running entries', () => {
    const grid = buildWeekGrid(
      [
        e({}),
        e({ durationSeconds: 1800 }),
        e({ entryDate: '2026-12-06' }),
        e({ projectId: 'p2', projectName: 'Beta', entryDate: '2026-12-01', durationSeconds: 7200 }),
        e({ projectId: null, projectName: null, isIdle: true, durationSeconds: 900 }),
        e({ startTime: '2026-12-01T09:00:00Z', endTime: null, durationSeconds: 0 }), // running
        e({ entryDate: '2026-12-07' }), // next week — ignored
      ],
      '2026-11-30',
    );
    expect(grid.rows.map((r) => r.projectName)).toEqual(['Alpha', 'Beta']);
    expect(grid.rows[0]!.days).toEqual([5400, 0, 0, 0, 0, 0, 3600]);
    expect(grid.rows[0]!.counts[0]).toBe(2);
    expect(grid.dailyTotals).toEqual([5400, 7200, 0, 0, 0, 0, 3600]);
    expect(grid.weekTotal).toBe(16200);
    expect(grid).toMatchObject({ idleSeconds: 900, idleCount: 1 });
  });

  it('groups project-less (non-idle) entries in a "No project" row', () => {
    const grid = buildWeekGrid([e({ projectId: null, projectName: null })], '2026-11-30');
    expect(grid.rows[0]).toMatchObject({ key: 'none', projectName: 'No project' });
  });
});

describe('validateEntryRange', () => {
  it('rejects equal wall-clock start/end in the owner timezone, including across DST', () => {
    // 2026-03-07 09:00 EST → 2026-03-08 09:00 EDT is only 23h but still "09:00 → 09:00".
    expect(
      validateEntryRange(
        new Date('2026-03-07T14:00:00Z'),
        new Date('2026-03-08T13:00:00Z'),
        'America/New_York',
      ),
    ).toBe('End time must be after start time');
  });

  it('accepts real ranges and ignores duration-only entries', () => {
    expect(
      validateEntryRange(new Date('2026-12-01T09:00:00Z'), new Date('2026-12-01T11:00:00Z'), 'UTC'),
    ).toBeNull();
    expect(validateEntryRange(null, null, 'UTC')).toBeNull();
  });
});
