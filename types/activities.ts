import type { ProductivityType } from '@/lib/db/schema/activities';
import type { SitesAppsKind } from '@/lib/validations/activities';

/** Computer Activities report payloads. Durations are seconds. */

export type ProductivityKey = ProductivityType | 'uncategorized';

export type CategoryRef = {
  id: string;
  name: string;
  color: string;
  productivityType: ProductivityType;
};

export type NamedSeconds = { name: string; seconds: number };

export type ActivitiesSummaryReport = {
  trackedSeconds: number;
  idleSeconds: number;
  sampleCount: number;
  productivity: Array<{ type: ProductivityKey; seconds: number }>;
  topApps: NamedSeconds[];
  topDomains: NamedSeconds[];
  daily: Array<{ date: string; trackedSeconds: number; idleSeconds: number }>;
};

export type SitesAppsRow = {
  /** Stable row key. */
  key: string;
  kind: 'app' | 'site' | 'app_site';
  app: string | null;
  domain: string | null;
  name: string;
  category: CategoryRef | null;
  trackedSeconds: number;
  sampleCount: number;
  /** Share of the filtered total tracked time, 0–100. */
  percent: number;
};

export type SitesAppsReport = {
  kind: SitesAppsKind;
  rows: SitesAppsRow[];
  totalTrackedSeconds: number;
  /** True when more rows matched than were returned. */
  truncated: boolean;
};

export type CategoryCard = {
  /** null = Uncategorized. */
  category: CategoryRef | null;
  trackedSeconds: number;
  sampleCount: number;
  percent: number;
};

export type CategoriesReport = { cards: CategoryCard[]; totalTrackedSeconds: number };

export type ScreenshotItem = {
  id: string;
  userId: string;
  userName: string;
  capturedAt: string;
  /** User-local (viewer TZ) date, for grouping. */
  dateKey: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  /** Short-lived signed URL; null if the file is missing / storage unavailable. */
  url: string | null;
};

export type ScreenshotsReport = {
  items: ScreenshotItem[];
  page: number;
  pageSize: number;
  total: number;
  screenshotsEnabled: boolean;
};

export type SignedScreenshotUrl = { url: string; expiresAt: string };

export type ActivitiesFilterOptions = {
  users: { id: string; name: string; isActive: boolean }[];
  categories: CategoryRef[];
};
