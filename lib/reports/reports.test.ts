import { describe, expect, it } from 'vitest';

import { buildTimeCsv, csvCell, formatDecimalHours } from '@/lib/reports/csv';
import { detectPreset, presetRange } from '@/lib/reports/date-presets';
import { resolveUserScope } from '@/lib/reports/scope';
import {
  detailsQuerySchema,
  reportFiltersSchema,
  searchParamsToObject,
  summaryQuerySchema,
} from '@/lib/validations/reports';

const P1 = '11111111-1111-4111-8111-111111111111';

describe('resolveUserScope', () => {
  const allowed = ['me', 'r1', 'r2'];
  it('returns all allowed IDs when nothing is requested', () => {
    expect(resolveUserScope(allowed, undefined)).toEqual(allowed);
    expect(resolveUserScope(allowed, [])).toEqual(allowed);
  });
  it('silently drops IDs outside the allowed list', () => {
    expect(resolveUserScope(allowed, ['r1', 'stranger'])).toEqual(['r1']);
  });
  it('falls back to the allowed list when every requested ID is dropped (RT-04)', () => {
    expect(resolveUserScope(['me'], ['stranger'])).toEqual(['me']);
    expect(resolveUserScope(allowed, ['stranger'])).toEqual(allowed);
  });
  it('never returns an ID outside the allowed list', () => {
    for (const requested of [['stranger'], ['stranger', 'r2'], undefined]) {
      expect(resolveUserScope(allowed, requested).every((id) => allowed.includes(id))).toBe(true);
    }
  });
});

describe('report filter schemas', () => {
  it('applies defaults and parses lists', () => {
    const q = reportFiltersSchema.parse({ from: '2026-11-30', to: '2026-12-06', projects: `${P1},${P1}` });
    expect(q).toMatchObject({ billable: 'all', includeIdle: false, projects: [P1] });
  });
  it('reads includeIdle=false as false (not coerced to true)', () => {
    expect(reportFiltersSchema.parse({ from: '2026-12-01', to: '2026-12-01', includeIdle: 'false' }).includeIdle).toBe(false);
    expect(reportFiltersSchema.parse({ from: '2026-12-01', to: '2026-12-01', includeIdle: 'true' }).includeIdle).toBe(true);
  });
  it('rejects from > to', () => {
    const r = reportFiltersSchema.safeParse({ from: '2026-12-02', to: '2026-12-01' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('Invalid date range');
  });
  it('rejects ranges over a year, allows a full leap year', () => {
    expect(reportFiltersSchema.safeParse({ from: '2024-01-01', to: '2024-12-31' }).success).toBe(true);
    expect(reportFiltersSchema.safeParse({ from: '2025-01-01', to: '2026-01-02' }).success).toBe(false);
  });
  it('rejects bad project IDs and invalid dates', () => {
    expect(reportFiltersSchema.safeParse({ from: '2026-12-01', to: '2026-12-01', projects: 'nope' }).success).toBe(false);
    expect(reportFiltersSchema.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success).toBe(false);
  });
  it('summary/details defaults', () => {
    expect(summaryQuerySchema.parse({ from: '2026-12-01', to: '2026-12-01' }).groupBy).toBe('project');
    expect(detailsQuerySchema.parse({ from: '2026-12-01', to: '2026-12-01', page: '3' })).toMatchObject({
      page: 3,
      sort: 'date',
      dir: 'desc',
    });
  });
  it('joins repeated params and drops empties', () => {
    const sp = new URLSearchParams('users=a&users=b&search=&from=2026-12-01');
    expect(searchParamsToObject(sp)).toEqual({ users: 'a,b', from: '2026-12-01' });
  });
});

describe('date presets', () => {
  const today = '2026-12-02'; // Wednesday
  it('this week runs Monday → Sunday', () => {
    expect(presetRange('this_week', today)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(presetRange('last_week', today)).toEqual({ from: '2026-11-23', to: '2026-11-29' });
  });
  it('handles month boundaries', () => {
    expect(presetRange('this_month', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(presetRange('last_month', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('last_month', '2026-03-15')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(presetRange('last_month', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });
  it('detects presets and falls back to custom', () => {
    expect(detectPreset({ from: '2026-11-30', to: '2026-12-06' }, today)).toBe('this_week');
    expect(detectPreset({ from: '2026-11-30', to: '2026-12-01' }, today)).toBe('custom');
  });
});

describe('CSV export', () => {
  it('formats duration as decimal hours', () => {
    expect(formatDecimalHours(9000)).toBe('2.5');
    expect(formatDecimalHours(3600)).toBe('1');
    expect(formatDecimalHours(1200)).toBe('0.33');
  });
  it('quotes and guards against formula injection', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
  });
  it('builds rows in the documented format, times in the given timezone', () => {
    const csv = buildTimeCsv(
      [
        {
          entryDate: '2026-11-30',
          userName: 'Ayesha Khan',
          projectName: 'Mobile App',
          description: 'API integration',
          startTime: new Date('2026-11-30T04:15:00Z'),
          endTime: new Date('2026-11-30T06:45:00Z'),
          durationSeconds: 9000,
          isBillable: true,
          isIdle: false,
          source: 'timer',
        },
      ],
      'Asia/Karachi',
    );
    expect(csv.split('\r\n')).toEqual([
      'Date,User,Project,Description,Start,End,Duration (h),Billable,Idle,Source',
      '2026-11-30,Ayesha Khan,Mobile App,API integration,09:15 AM,11:45 AM,2.5,Yes,No,timer',
      '',
    ]);
  });
});
