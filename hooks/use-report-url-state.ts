'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';

import {
  BILLABLE_FILTERS,
  DETAILS_SORT_FIELDS,
  MAX_REPORT_RANGE_DAYS,
  rangeDays,
  SORT_DIRECTIONS,
  SUMMARY_GROUP_BY,
  type BillableFilter,
  type DetailsSortField,
  type SortDirection,
  type SummaryGroupBy,
} from '@/lib/validations/reports';
import { isDateKey } from '@/lib/week';

/**
 * Time report state lives in the URL (shareable / bookmarkable links):
 * `?tab&from&to&projects&users&billable&idle&groupBy&q&page&sort&dir`.
 * Invalid or missing values fall back to defaults; the server re-validates.
 */

export const REPORT_TABS = ['summary', 'details', 'by-day'] as const;
export type ReportTab = (typeof REPORT_TABS)[number];

export type ReportUrlState = {
  tab: ReportTab;
  from: string;
  to: string;
  projects: string[];
  users: string[];
  billable: BillableFilter;
  includeIdle: boolean;
  groupBy: SummaryGroupBy;
  search: string;
  page: number;
  sort: DetailsSortField;
  dir: SortDirection;
};

type UrlKey =
  | 'tab'
  | 'from'
  | 'to'
  | 'projects'
  | 'users'
  | 'billable'
  | 'idle'
  | 'groupBy'
  | 'q'
  | 'page'
  | 'sort'
  | 'dir';

export type ReportUrlPatch = Partial<Record<UrlKey, string | null>>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function oneOf<T extends string>(values: readonly T[], v: string | null, fallback: T): T {
  return v !== null && (values as readonly string[]).includes(v) ? (v as T) : fallback;
}

function list(v: string | null): string[] {
  return v ? [...new Set(v.split(',').map((s) => s.trim()).filter(Boolean))] : [];
}

export function parseReportUrl(
  sp: Pick<URLSearchParams, 'get'>,
  defaults: { from: string; to: string },
): ReportUrlState {
  let from = sp.get('from') ?? '';
  let to = sp.get('to') ?? '';
  if (!isDateKey(from) || !isDateKey(to) || from > to || rangeDays(from, to) > MAX_REPORT_RANGE_DAYS) {
    ({ from, to } = defaults);
  }
  const page = Number(sp.get('page'));
  return {
    tab: oneOf(REPORT_TABS, sp.get('tab'), 'summary'),
    from,
    to,
    projects: list(sp.get('projects')).filter((id) => UUID_RE.test(id)),
    users: list(sp.get('users')),
    billable: oneOf(BILLABLE_FILTERS, sp.get('billable'), 'all'),
    includeIdle: sp.get('idle') === 'true',
    groupBy: oneOf(SUMMARY_GROUP_BY, sp.get('groupBy'), 'project'),
    search: (sp.get('q') ?? '').slice(0, 200),
    page: Number.isInteger(page) && page > 0 ? page : 1,
    sort: oneOf(DETAILS_SORT_FIELDS, sp.get('sort'), 'date'),
    dir: oneOf(SORT_DIRECTIONS, sp.get('dir'), 'desc'),
  };
}

/** Common filter params for the API (shared by every sub-report + export). */
export function filterParams(s: ReportUrlState): URLSearchParams {
  const p = new URLSearchParams({ from: s.from, to: s.to });
  if (s.projects.length) p.set('projects', s.projects.join(','));
  if (s.users.length) p.set('users', s.users.join(','));
  if (s.billable !== 'all') p.set('billable', s.billable);
  if (s.includeIdle) p.set('includeIdle', 'true');
  return p;
}

/**
 * Returns `update(patch)` that merges a patch into the current query string
 * (null/'' removes a key) via router.replace. Unless the patch sets `page`,
 * any change resets pagination to page 1.
 */
export function useUrlUpdater() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  return useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === undefined || value === '') next.delete(key);
        else next.set(key, value);
      }
      if (!('page' in patch)) next.delete('page');
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );
}

export function useReportUrlState(defaults: { from: string; to: string }) {
  const sp = useSearchParams();
  const update: (patch: ReportUrlPatch) => void = useUrlUpdater();

  const state = useMemo(
    () => parseReportUrl(sp, defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- defaults are primitives
    [sp, defaults.from, defaults.to],
  );

  return { state, update };
}
