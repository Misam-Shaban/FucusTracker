import 'server-only';

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';

import { db } from '@/lib/db';
import { activityCategories, activitySamples, organizations, screenshots, users } from '@/lib/db/schema';
import { NotFoundError } from '@/lib/errors';
import type { ReportScope } from '@/lib/queries/reports-time.queries';
import { createSignedUrls } from '@/lib/storage';
import {
  SCREENSHOTS_PAGE_SIZE,
  SITES_APPS_LIMIT,
  UNCATEGORIZED,
  type SitesAppsKind,
} from '@/lib/validations/activities';
import { addDaysToDateKey, dateKeyToUTC, toDateKey } from '@/lib/week';
import type {
  ActivitiesSummaryReport,
  CategoriesReport,
  CategoryCard,
  CategoryRef,
  ProductivityKey,
  ScreenshotsReport,
  SitesAppsReport,
  SitesAppsRow,
} from '@/types/activities';

/**
 * Computer Activities reports (modules/reports-computer-activities.md §6).
 * Each sample is a 1-minute chunk: tracked = 60 − idle_seconds for active
 * samples, 0 for idle ones (idle samples never count as tracked time).
 * Date filters are user-local days converted to a UTC [start, end) range.
 */

export type ActivityRange = { from: string; to: string; timeZone: string };

const s = activitySamples;

const trackedSeconds = sql<number>`coalesce(sum(case when ${s.isIdle} then 0 else 60 - ${s.idleSeconds} end), 0)::int8`.mapWith(Number);
const idleSeconds = sql<number>`coalesce(sum(case when ${s.isIdle} then 60 else ${s.idleSeconds} end), 0)::int8`.mapWith(Number);
const sampleCount = sql<number>`count(*)::int`.mapWith(Number);

function utcRange(r: ActivityRange): { start: Date; end: Date } {
  return { start: dateKeyToUTC(r.from, r.timeZone), end: dateKeyToUTC(addDaysToDateKey(r.to, 1), r.timeZone) };
}

function sampleWhere(scope: ReportScope, r: ActivityRange, category?: string): SQL {
  const { start, end } = utcRange(r);
  const c: SQL[] = [
    eq(s.organizationId, scope.organizationId),
    inArray(s.userId, scope.userIds),
    gte(s.sampleAt, start),
    lt(s.sampleAt, end),
  ];
  if (category === UNCATEGORIZED) c.push(isNull(s.categoryId));
  else if (category) c.push(eq(s.categoryId, category));
  return and(...c) as SQL;
}

const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);

export async function listOrgCategories(organizationId: string): Promise<CategoryRef[]> {
  return db
    .select({
      id: activityCategories.id,
      name: activityCategories.name,
      color: activityCategories.color,
      productivityType: activityCategories.productivityType,
    })
    .from(activityCategories)
    .where(eq(activityCategories.organizationId, organizationId))
    .orderBy(asc(activityCategories.name));
}

// ─── Summary ────────────────────────────────────────────────────────────────

const PRODUCTIVITY_ORDER: ProductivityKey[] = ['productive', 'neutral', 'unproductive', 'uncategorized'];

function emptyDaily(r: ActivityRange) {
  const days: ActivitiesSummaryReport['daily'] = [];
  for (let d = r.from; d <= r.to; d = addDaysToDateKey(d, 1)) days.push({ date: d, trackedSeconds: 0, idleSeconds: 0 });
  return days;
}

export async function getActivitiesSummary(scope: ReportScope, r: ActivityRange): Promise<ActivitiesSummaryReport> {
  const empty: ActivitiesSummaryReport = {
    trackedSeconds: 0,
    idleSeconds: 0,
    sampleCount: 0,
    productivity: [],
    topApps: [],
    topDomains: [],
    daily: emptyDaily(r),
  };
  if (scope.userIds.length === 0) return empty;
  const where = sampleWhere(scope, r);
  const productivityType = sql<ProductivityKey>`coalesce(${activityCategories.productivityType}, 'uncategorized')`;
  const localDay = sql<string>`to_char(${s.sampleAt} at time zone ${r.timeZone}, 'YYYY-MM-DD')`;

  const [[totals], byType, apps, domains, daily] = await Promise.all([
    db.select({ trackedSeconds, idleSeconds, sampleCount }).from(s).where(where),
    db
      .select({ type: productivityType, seconds: trackedSeconds })
      .from(s)
      .leftJoin(activityCategories, eq(activityCategories.id, s.categoryId))
      .where(where)
      .groupBy(productivityType),
    db
      .select({ name: s.activeApp, seconds: trackedSeconds })
      .from(s)
      .where(where)
      .groupBy(s.activeApp)
      .orderBy(desc(trackedSeconds))
      .limit(10),
    db
      .select({ name: sql<string>`${s.activeDomain}`, seconds: trackedSeconds })
      .from(s)
      .where(and(where, isNotNull(s.activeDomain)))
      .groupBy(s.activeDomain)
      .orderBy(desc(trackedSeconds))
      .limit(10),
    db
      .select({ date: localDay, trackedSeconds, idleSeconds })
      .from(s)
      .where(where)
      // Positional: the tz is a bind parameter, so repeating the expression wouldn't match.
      .groupBy(sql`1`),
  ]);

  const byDate = new Map(daily.map((d) => [d.date, d]));
  return {
    trackedSeconds: totals?.trackedSeconds ?? 0,
    idleSeconds: totals?.idleSeconds ?? 0,
    sampleCount: totals?.sampleCount ?? 0,
    productivity: PRODUCTIVITY_ORDER.map((type) => ({
      type,
      seconds: byType.find((b) => b.type === type)?.seconds ?? 0,
    })).filter((p) => p.seconds > 0),
    topApps: apps.filter((a) => a.seconds > 0),
    topDomains: domains.filter((d) => d.seconds > 0),
    daily: empty.daily.map((d) => byDate.get(d.date) ?? d),
  };
}

// ─── Sites & Apps ───────────────────────────────────────────────────────────

export async function getSitesApps(
  scope: ReportScope,
  r: ActivityRange,
  opts: { kind: SitesAppsKind; category?: string },
): Promise<SitesAppsReport> {
  const empty: SitesAppsReport = { kind: opts.kind, rows: [], totalTrackedSeconds: 0, truncated: false };
  if (scope.userIds.length === 0) return empty;
  let where = sampleWhere(scope, r, opts.category);
  if (opts.kind === 'sites') where = and(where, isNotNull(s.activeDomain)) as SQL;

  // Category shown per row = the most common category among its samples.
  const modeCategory = sql<string | null>`mode() within group (order by ${s.categoryId})`;
  const appCol = opts.kind === 'sites' ? sql<string | null>`null` : sql<string | null>`${s.activeApp}`;
  const domainCol = opts.kind === 'apps' ? sql<string | null>`null` : sql<string | null>`${s.activeDomain}`;
  const groupCols =
    opts.kind === 'apps' ? [s.activeApp] : opts.kind === 'sites' ? [s.activeDomain] : [s.activeApp, s.activeDomain];

  const [rows, [total], categories] = await Promise.all([
    db
      .select({ app: appCol, domain: domainCol, trackedSeconds, sampleCount, categoryId: modeCategory })
      .from(s)
      .where(where)
      .groupBy(...groupCols)
      .orderBy(desc(trackedSeconds), desc(sampleCount))
      .limit(SITES_APPS_LIMIT + 1),
    db.select({ trackedSeconds }).from(s).where(where),
    listOrgCategories(scope.organizationId),
  ]);

  const catById = new Map(categories.map((c) => [c.id, c]));
  const totalTracked = total?.trackedSeconds ?? 0;
  const kindOf: SitesAppsRow['kind'] = opts.kind === 'apps' ? 'app' : opts.kind === 'sites' ? 'site' : 'app_site';

  return {
    kind: opts.kind,
    truncated: rows.length > SITES_APPS_LIMIT,
    totalTrackedSeconds: totalTracked,
    rows: rows.slice(0, SITES_APPS_LIMIT).map((row) => ({
      key: `${row.app ?? ''}|${row.domain ?? ''}`,
      kind: kindOf,
      app: row.app,
      domain: row.domain,
      name: [row.app, row.domain].filter(Boolean).join(' · ') || 'Unknown',
      category: row.categoryId ? (catById.get(row.categoryId) ?? null) : null,
      trackedSeconds: row.trackedSeconds,
      sampleCount: row.sampleCount,
      percent: percent(row.trackedSeconds, totalTracked),
    })),
  };
}

// ─── Categories ─────────────────────────────────────────────────────────────

/** Every org category (even at 0) + Uncategorized when it has samples. */
export async function getCategoriesReport(scope: ReportScope, r: ActivityRange): Promise<CategoriesReport> {
  const categories = await listOrgCategories(scope.organizationId);
  const rows =
    scope.userIds.length === 0
      ? []
      : await db
          .select({ categoryId: s.categoryId, trackedSeconds, sampleCount })
          .from(s)
          .where(sampleWhere(scope, r))
          .groupBy(s.categoryId);

  const total = rows.reduce((acc, row) => acc + row.trackedSeconds, 0);
  const byId = new Map(rows.map((row) => [row.categoryId ?? UNCATEGORIZED, row]));
  const cards: CategoryCard[] = categories.map((c) => {
    const row = byId.get(c.id);
    const tracked = row?.trackedSeconds ?? 0;
    return { category: c, trackedSeconds: tracked, sampleCount: row?.sampleCount ?? 0, percent: percent(tracked, total) };
  });
  const none = byId.get(UNCATEGORIZED);
  if (none && none.sampleCount > 0) {
    cards.push({
      category: null,
      trackedSeconds: none.trackedSeconds,
      sampleCount: none.sampleCount,
      percent: percent(none.trackedSeconds, total),
    });
  }
  cards.sort((a, b) => b.trackedSeconds - a.trackedSeconds);
  return { cards, totalTrackedSeconds: total };
}

// ─── Screenshots ────────────────────────────────────────────────────────────

const userName = sql<string>`coalesce(nullif(${users.fullName}, ''), ${users.email})`;

async function screenshotsEnabled(organizationId: string): Promise<boolean> {
  const [org] = await db
    .select({ enabled: organizations.screenshotEnabled })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  return org?.enabled ?? true;
}

export async function listScreenshots(scope: ReportScope, r: ActivityRange, page: number): Promise<ScreenshotsReport> {
  const enabled = await screenshotsEnabled(scope.organizationId);
  const base = { page, pageSize: SCREENSHOTS_PAGE_SIZE, screenshotsEnabled: enabled };
  if (scope.userIds.length === 0) return { ...base, items: [], total: 0 };

  const { start, end } = utcRange(r);
  const where = and(
    eq(screenshots.organizationId, scope.organizationId),
    inArray(screenshots.userId, scope.userIds),
    gte(screenshots.capturedAt, start),
    lt(screenshots.capturedAt, end),
  );
  const [rows, [count]] = await Promise.all([
    db
      .select({
        id: screenshots.id,
        userId: screenshots.userId,
        userName,
        capturedAt: screenshots.capturedAt,
        storagePath: screenshots.storagePath,
        width: screenshots.width,
        height: screenshots.height,
        fileSizeBytes: screenshots.fileSizeBytes,
      })
      .from(screenshots)
      .innerJoin(users, eq(users.id, screenshots.userId))
      .where(where)
      .orderBy(desc(screenshots.capturedAt), asc(screenshots.id))
      .limit(SCREENSHOTS_PAGE_SIZE)
      .offset((page - 1) * SCREENSHOTS_PAGE_SIZE),
    db.select({ n: sampleCount }).from(screenshots).where(where),
  ]);

  const urls = await createSignedUrls(rows.map((row) => row.storagePath));
  return {
    ...base,
    total: count?.n ?? 0,
    items: rows.map(({ storagePath, capturedAt, ...row }) => ({
      ...row,
      capturedAt: capturedAt.toISOString(),
      dateKey: toDateKey(capturedAt, r.timeZone),
      url: urls.get(storagePath) ?? null,
    })),
  };
}

/** Screenshot row if it is in the org AND owned by an allowed user; else 404 (never 403, to avoid leaking IDs). */
export async function getScreenshotForViewer(scope: ReportScope, id: string) {
  if (scope.userIds.length === 0) throw new NotFoundError('Screenshot not found');
  const [row] = await db
    .select({ id: screenshots.id, storagePath: screenshots.storagePath, capturedAt: screenshots.capturedAt })
    .from(screenshots)
    .where(
      and(
        eq(screenshots.id, id),
        eq(screenshots.organizationId, scope.organizationId),
        inArray(screenshots.userId, scope.userIds),
      ),
    )
    .limit(1);
  if (!row) throw new NotFoundError('Screenshot not found');
  return row;
}
