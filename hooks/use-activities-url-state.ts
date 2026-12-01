'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

import { useUrlUpdater } from '@/hooks/use-report-url-state';
import { SITES_APPS_KINDS, UNCATEGORIZED, type SitesAppsKind } from '@/lib/validations/activities';
import { MAX_REPORT_RANGE_DAYS, rangeDays } from '@/lib/validations/reports';
import { isDateKey } from '@/lib/week';

/**
 * Computer Activities state in the URL (shareable):
 * `?tab&from&to&users&category&kind&page`.
 */

export const ACTIVITY_TABS = ['summary', 'sites-apps', 'categories', 'screenshots'] as const;
export type ActivityTab = (typeof ACTIVITY_TABS)[number];

export type ActivitiesUrlState = {
  tab: ActivityTab;
  from: string;
  to: string;
  users: string[];
  /** Category id, `uncategorized`, or '' (all). */
  category: string;
  kind: SitesAppsKind;
  page: number;
};

export type ActivitiesUrlPatch = Partial<
  Record<'tab' | 'from' | 'to' | 'users' | 'category' | 'kind' | 'page', string | null>
>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseActivitiesUrl(
  sp: Pick<URLSearchParams, 'get'>,
  defaults: { from: string; to: string },
): ActivitiesUrlState {
  let from = sp.get('from') ?? '';
  let to = sp.get('to') ?? '';
  if (!isDateKey(from) || !isDateKey(to) || from > to || rangeDays(from, to) > MAX_REPORT_RANGE_DAYS) {
    ({ from, to } = defaults);
  }
  const tab = sp.get('tab');
  const kind = sp.get('kind');
  const category = sp.get('category') ?? '';
  const page = Number(sp.get('page'));
  return {
    tab: (ACTIVITY_TABS as readonly string[]).includes(tab ?? '') ? (tab as ActivityTab) : 'summary',
    from,
    to,
    users: [...new Set((sp.get('users') ?? '').split(',').map((v) => v.trim()).filter(Boolean))],
    category: category === UNCATEGORIZED || UUID_RE.test(category) ? category : '',
    kind: (SITES_APPS_KINDS as readonly string[]).includes(kind ?? '') ? (kind as SitesAppsKind) : 'both',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** `from`, `to`, `users` for API calls. */
export function activitiesParams(s: Pick<ActivitiesUrlState, 'from' | 'to' | 'users'>): URLSearchParams {
  const p = new URLSearchParams({ from: s.from, to: s.to });
  if (s.users.length) p.set('users', s.users.join(','));
  return p;
}

export function useActivitiesUrlState(defaults: { from: string; to: string }) {
  const sp = useSearchParams();
  const update: (patch: ActivitiesUrlPatch) => void = useUrlUpdater();
  const state = useMemo(
    () => parseActivitiesUrl(sp, defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- defaults are primitives
    [sp, defaults.from, defaults.to],
  );
  return { state, update };
}
