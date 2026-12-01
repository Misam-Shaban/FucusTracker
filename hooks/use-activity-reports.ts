'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { activitiesParams, type ActivitiesUrlState } from '@/hooks/use-activities-url-state';
import { fetchData } from '@/lib/fetcher';
import { qk } from '@/lib/query-keys';
import type { SitesAppsKind } from '@/lib/validations/activities';
import type {
  ActivitiesSummaryReport,
  CategoriesReport,
  ScreenshotsReport,
  SignedScreenshotUrl,
  SitesAppsReport,
} from '@/types/activities';

type Range = Pick<ActivitiesUrlState, 'from' | 'to' | 'users'>;
const key = (s: Range) => ({ from: s.from, to: s.to, users: s.users });

export function useActivitiesSummary(s: Range) {
  return useQuery({
    queryKey: qk.reports.activitiesSummary(key(s)),
    queryFn: () => fetchData<ActivitiesSummaryReport>(`/api/reports/activities/summary?${activitiesParams(s)}`),
    placeholderData: keepPreviousData,
  });
}

export function useSitesApps(s: Range, opts: { kind: SitesAppsKind; category: string }) {
  const params = activitiesParams(s);
  params.set('kind', opts.kind);
  if (opts.category) params.set('category', opts.category);
  return useQuery({
    queryKey: qk.reports.sitesApps({ ...key(s), kind: opts.kind, category: opts.category }),
    queryFn: () => fetchData<SitesAppsReport>(`/api/reports/activities/sites-apps?${params}`),
    placeholderData: keepPreviousData,
  });
}

export function useActivityCategories(s: Range) {
  return useQuery({
    queryKey: qk.reports.categories(key(s)),
    queryFn: () => fetchData<CategoriesReport>(`/api/reports/activities/categories?${activitiesParams(s)}`),
    placeholderData: keepPreviousData,
  });
}

export function useScreenshots(s: Range & { page: number }) {
  const params = activitiesParams(s);
  params.set('page', String(s.page));
  return useQuery({
    queryKey: qk.reports.screenshots({ ...key(s), page: s.page }),
    queryFn: () => fetchData<ScreenshotsReport>(`/api/reports/activities/screenshots?${params}`),
    placeholderData: keepPreviousData,
    // Signed URLs last 1h; refresh the page of URLs well before that.
    staleTime: 30 * 60_000,
    refetchInterval: 45 * 60_000,
  });
}

/** Fresh signed URL (expired gallery URL, or `download` for a save-as link). */
export function fetchScreenshotUrl(id: string, download = false): Promise<SignedScreenshotUrl> {
  return fetchData<SignedScreenshotUrl>(
    `/api/reports/activities/screenshots/${encodeURIComponent(id)}/url${download ? '?download=1' : ''}`,
  );
}
