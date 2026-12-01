import { addDaysToDateKey, getWeekStartForDateKey } from '@/lib/week';

/**
 * Report date-range presets (modules/reports-time.md §4). Pure calendar math on
 * `yyyy-MM-dd` keys; `today` must already be the user-local date (their timezone).
 */

export const DATE_PRESETS = [
  'today',
  'this_week',
  'last_week',
  'this_month',
  'last_month',
] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];

export const DATE_PRESET_LABELS: Record<DatePreset | 'custom', string> = {
  today: 'Today',
  this_week: 'This week',
  last_week: 'Last week',
  this_month: 'This month',
  last_month: 'Last month',
  custom: 'Custom',
};

export type DateRange = { from: string; to: string };

const pad = (n: number) => String(n).padStart(2, '0');

/** Last calendar day of the month containing `key`. */
function monthEnd(key: string): string {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${pad(m)}-${pad(last)}`;
}

/** Inclusive range for `preset`. Weeks run Monday → Sunday. */
export function presetRange(preset: DatePreset, today: string): DateRange {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'this_week': {
      const from = getWeekStartForDateKey(today);
      return { from, to: addDaysToDateKey(from, 6) };
    }
    case 'last_week': {
      const from = addDaysToDateKey(getWeekStartForDateKey(today), -7);
      return { from, to: addDaysToDateKey(from, 6) };
    }
    case 'this_month': {
      const from = `${today.slice(0, 7)}-01`;
      return { from, to: monthEnd(from) };
    }
    case 'last_month': {
      const prev = addDaysToDateKey(`${today.slice(0, 7)}-01`, -1);
      return { from: `${prev.slice(0, 7)}-01`, to: monthEnd(prev) };
    }
  }
}

/** The preset that produces exactly `range`, or 'custom'. */
export function detectPreset(range: DateRange, today: string): DatePreset | 'custom' {
  for (const p of DATE_PRESETS) {
    const r = presetRange(p, today);
    if (r.from === range.from && r.to === range.to) return p;
  }
  return 'custom';
}
