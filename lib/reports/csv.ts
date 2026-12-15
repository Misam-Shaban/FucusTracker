import { secondsToHours, TIME_FORMAT } from '@/lib/time';
import { formatInTZ } from '@/lib/week';

/** CSV export for Time reports (modules/reports-time.md §8). Pure — no DB. */

export const TIME_CSV_HEADER = [
  'Date',
  'User',
  'Project',
  'Description',
  'Start',
  'End',
  'Duration (h)',
  'Billable',
  'Idle',
  'Source',
] as const;

export type TimeCsvRow = {
  entryDate: string;
  userName: string;
  projectName: string | null;
  description: string;
  startTime: Date | null;
  endTime: Date | null;
  durationSeconds: number;
  isBillable: boolean;
  isIdle: boolean;
  source: string;
};

/**
 * RFC 4180 quoting, plus formula-injection guard: a cell starting with
 * = + - @ (or tab/CR) is prefixed with `'` so spreadsheets treat it as text.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Decimal hours, e.g. 9000 → "2.5", 3600 → "1". */
export function formatDecimalHours(seconds: number): string {
  return String(secondsToHours(seconds));
}

export function buildTimeCsv(rows: readonly TimeCsvRow[], timeZone: string): string {
  const time = (d: Date | null) => (d ? formatInTZ(d, timeZone, TIME_FORMAT) : '');
  const lines = [TIME_CSV_HEADER.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.entryDate,
        r.userName,
        r.projectName ?? 'No project',
        r.description,
        time(r.startTime),
        time(r.endTime),
        formatDecimalHours(r.durationSeconds),
        r.isBillable ? 'Yes' : 'No',
        r.isIdle ? 'Yes' : 'No',
        r.source,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}
