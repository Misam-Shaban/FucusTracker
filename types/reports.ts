import type { SummaryGroupBy } from '@/lib/validations/reports';

/** Time report API payloads (modules/reports-time.md §3, §6). Durations are seconds. */

export type TimeTotals = {
  totalSeconds: number;
  billableSeconds: number;
  nonBillableSeconds: number;
  idleSeconds: number;
  entryCount: number;
};

export type SummaryRow = TimeTotals & {
  /** project id / user id / date key. `null` = entries with no project. */
  key: string | null;
  label: string;
  /** Project colour (groupBy=project only). */
  color: string | null;
};

export type TimeSummaryReport = {
  groupBy: SummaryGroupBy;
  rows: SummaryRow[];
  totals: TimeTotals;
};

export type DetailsRow = {
  id: string;
  entryDate: string;
  startTime: string | null;
  endTime: string | null;
  durationSeconds: number;
  description: string;
  isBillable: boolean;
  isIdle: boolean;
  source: string;
  userId: string;
  userName: string;
  avatarUrl: string | null;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
};

export type TimeDetailsReport = {
  rows: DetailsRow[];
  page: number;
  pageSize: number;
  total: number;
  totalSeconds: number;
};

export type ByDayRow = TimeTotals & { date: string };

export type TimeByDayReport = {
  rows: ByDayRow[];
  totals: TimeTotals;
};

export type ReportFilterOptions = {
  users: { id: string; name: string; isActive: boolean }[];
  projects: { id: string; name: string; color: string; status: string }[];
};
