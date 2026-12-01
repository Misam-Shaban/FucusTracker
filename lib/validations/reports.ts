import { z } from 'zod';

import { dateKeySchema } from '@/lib/validations/time-entry';

/**
 * Time report filters (modules/reports-time.md §4, §10).
 * Parsed from URL query params, so every field arrives as a string.
 * Shared by the Route Handlers (authoritative) and the client URL state.
 */

export const MAX_REPORT_RANGE_DAYS = 366;
export const REPORT_PAGE_SIZE = 50;
export const MAX_EXPORT_ROWS = 10_000;

export const BILLABLE_FILTERS = ['all', 'billable', 'non_billable'] as const;
export type BillableFilter = (typeof BILLABLE_FILTERS)[number];

export const SUMMARY_GROUP_BY = ['project', 'user', 'day'] as const;
export type SummaryGroupBy = (typeof SUMMARY_GROUP_BY)[number];

export const DETAILS_SORT_FIELDS = ['date', 'user', 'project', 'duration', 'billable'] as const;
export type DetailsSortField = (typeof DETAILS_SORT_FIELDS)[number];

export const SORT_DIRECTIONS = ['asc', 'desc'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

/** `a,b,c` (or repeated params, already joined) → deduped array; empty → undefined. */
export function csvList<T extends z.ZodType<string>>(item: T) {
  return z.preprocess((v) => {
    if (v === undefined || v === null) return undefined;
    const parts = String(v)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length > 0 ? [...new Set(parts)] : undefined;
  }, z.array(item).max(500).optional());
}

/** `true`/`1` → true; anything absent → false. (`z.coerce.boolean` would read "false" as true.) */
const boolParam = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const baseFilters = z.object({
  from: dateKeySchema,
  to: dateKeySchema,
  projects: csvList(z.string().uuid()),
  users: csvList(z.string().min(1).max(100)),
  billable: z.enum(BILLABLE_FILTERS).default('all'),
  includeIdle: boolParam,
});

/** Inclusive day count of a `from`..`to` date-key range. */
export function rangeDays(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
}

export function checkRange(d: { from: string; to: string }, ctx: z.RefinementCtx): void {
  if (d.from > d.to) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'Invalid date range' });
  } else if (rangeDays(d.from, d.to) > MAX_REPORT_RANGE_DAYS) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'Range too large (max 1 year)' });
  }
}

export const reportFiltersSchema = baseFilters.superRefine(checkRange);
export type ReportFilters = z.output<typeof reportFiltersSchema>;

export const summaryQuerySchema = baseFilters
  .extend({ groupBy: z.enum(SUMMARY_GROUP_BY).default('project') })
  .superRefine(checkRange);
export type SummaryQuery = z.output<typeof summaryQuerySchema>;

export const detailsQuerySchema = baseFilters
  .extend({
    search: z.string().trim().max(200).optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    sort: z.enum(DETAILS_SORT_FIELDS).default('date'),
    dir: z.enum(SORT_DIRECTIONS).default('desc'),
  })
  .superRefine(checkRange);
export type DetailsQuery = z.output<typeof detailsQuerySchema>;

export const exportQuerySchema = baseFilters
  .extend({
    search: z.string().trim().max(200).optional(),
    format: z.literal('csv').default('csv'),
  })
  .superRefine(checkRange);
export type ExportQuery = z.output<typeof exportQuerySchema>;

/**
 * URLSearchParams → plain object for Zod. Repeated keys are joined with ','
 * so `?users=a&users=b` and `?users=a,b` mean the same thing; empty values are dropped.
 */
export function searchParamsToObject(sp: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of new Set(sp.keys())) {
    const value = sp
      .getAll(key)
      .filter((v) => v !== '')
      .join(',');
    if (value !== '') out[key] = value;
  }
  return out;
}
