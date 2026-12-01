import 'server-only';

import { and, asc, between, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';

import { db } from '@/lib/db';
import { projectMembers, projects, timeEntries, users, type User } from '@/lib/db/schema';
import { REPORT_PAGE_SIZE, type BillableFilter, type DetailsSortField, type SortDirection, type SummaryGroupBy } from '@/lib/validations/reports';
import { addDaysToDateKey } from '@/lib/week';
import type {
  ByDayRow,
  DetailsRow,
  ReportFilterOptions,
  SummaryRow,
  TimeByDayReport,
  TimeDetailsReport,
  TimeSummaryReport,
  TimeTotals,
} from '@/types/reports';

/**
 * Time reports (modules/reports-time.md §5). Server-side SQL aggregation over
 * `time_entries`. Every query is bounded by organization + an already
 * role-scoped list of user IDs (see getAllowedUserIds / resolveUserScope).
 */

type Actor = Pick<User, 'id' | 'organizationId' | 'role'>;

/** Org + the effective (allowed ∩ requested) user IDs. */
export type ReportScope = { organizationId: string; userIds: string[] };

export type TimeFilters = {
  from: string;
  to: string;
  projects?: string[];
  billable: BillableFilter;
  includeIdle: boolean;
  search?: string;
};

const te = timeEntries;

// postgres-js returns bigint sums as strings → map to numbers.
const totalSeconds = sql<number>`coalesce(sum(${te.durationSeconds}), 0)::int8`.mapWith(Number);
const billableSeconds = sql<number>`coalesce(sum(case when ${te.isBillable} then ${te.durationSeconds} else 0 end), 0)::int8`.mapWith(Number);
const idleSeconds = sql<number>`coalesce(sum(case when ${te.isIdle} then ${te.durationSeconds} else 0 end), 0)::int8`.mapWith(Number);
const entryCount = sql<number>`count(*)::int`.mapWith(Number);

const aggregates = { totalSeconds, billableSeconds, idleSeconds, entryCount };

const userName = sql<string>`coalesce(nullif(${users.fullName}, ''), ${users.email})`;

function whereFor(scope: ReportScope, f: TimeFilters): SQL {
  const conditions: SQL[] = [
    eq(te.organizationId, scope.organizationId),
    between(te.entryDate, f.from, f.to),
    inArray(te.userId, scope.userIds),
  ];
  if (f.projects && f.projects.length > 0) conditions.push(inArray(te.projectId, f.projects));
  if (f.billable === 'billable') conditions.push(eq(te.isBillable, true));
  else if (f.billable === 'non_billable') conditions.push(eq(te.isBillable, false));
  if (!f.includeIdle) conditions.push(eq(te.isIdle, false));
  if (f.search) {
    conditions.push(ilike(te.description, `%${f.search.replace(/[%_\\]/g, '\\$&')}%`));
  }
  return and(...conditions) as SQL;
}

type Aggregates = { totalSeconds: number; billableSeconds: number; idleSeconds: number; entryCount: number };

function toTotals(a: Aggregates): TimeTotals {
  return { ...a, nonBillableSeconds: a.totalSeconds - a.billableSeconds };
}

function sumTotals(rows: readonly Aggregates[]): TimeTotals {
  const sum = rows.reduce<Aggregates>(
    (acc, r) => ({
      totalSeconds: acc.totalSeconds + r.totalSeconds,
      billableSeconds: acc.billableSeconds + r.billableSeconds,
      idleSeconds: acc.idleSeconds + r.idleSeconds,
      entryCount: acc.entryCount + r.entryCount,
    }),
    { totalSeconds: 0, billableSeconds: 0, idleSeconds: 0, entryCount: 0 },
  );
  return toTotals(sum);
}

const EMPTY_TOTALS = sumTotals([]);

// ─── Summary ────────────────────────────────────────────────────────────────

export async function getTimeSummary(
  scope: ReportScope,
  f: TimeFilters,
  groupBy: SummaryGroupBy,
): Promise<TimeSummaryReport> {
  if (scope.userIds.length === 0) return { groupBy, rows: [], totals: EMPTY_TOTALS };
  const where = whereFor(scope, f);
  let rows: SummaryRow[];

  if (groupBy === 'project') {
    // LEFT JOIN: archived/deleted projects and idle (null project) rows stay visible.
    const raw = await db
      .select({ key: te.projectId, name: projects.name, color: projects.color, ...aggregates })
      .from(te)
      .leftJoin(projects, eq(projects.id, te.projectId))
      .where(where)
      .groupBy(te.projectId, projects.name, projects.color)
      .orderBy(desc(totalSeconds));
    rows = raw.map(({ key, name, color, ...a }) => ({
      key,
      label: key ? (name ?? 'Unknown project') : 'No project',
      color: key ? color : null,
      ...toTotals(a),
    }));
  } else if (groupBy === 'user') {
    const raw = await db
      .select({ key: users.id, name: userName, ...aggregates })
      .from(te)
      .innerJoin(users, eq(users.id, te.userId))
      .where(where)
      .groupBy(users.id, users.fullName, users.email)
      .orderBy(desc(totalSeconds));
    rows = raw.map(({ key, name, ...a }) => ({ key, label: name, color: null, ...toTotals(a) }));
  } else {
    const raw = await db
      .select({ key: te.entryDate, ...aggregates })
      .from(te)
      .where(where)
      .groupBy(te.entryDate)
      .orderBy(asc(te.entryDate));
    rows = raw.map(({ key, ...a }) => ({ key, label: key, color: null, ...toTotals(a) }));
  }

  return { groupBy, rows, totals: sumTotals(rows) };
}

// ─── Details ────────────────────────────────────────────────────────────────

function detailsOrder(sort: DetailsSortField, dir: SortDirection): SQL[] {
  const d = dir === 'asc' ? asc : desc;
  const tiebreak = [desc(te.entryDate), sql`${te.startTime} desc nulls last`, asc(te.id)];
  switch (sort) {
    case 'date':
      return [d(te.entryDate), sql`${te.startTime} ${sql.raw(dir)} nulls last`, asc(te.id)];
    case 'user':
      return [d(userName), ...tiebreak];
    case 'project':
      return [sql`${projects.name} ${sql.raw(dir)} nulls last`, ...tiebreak];
    case 'duration':
      return [d(te.durationSeconds), ...tiebreak];
    case 'billable':
      return [d(te.isBillable), ...tiebreak];
  }
}

const detailsColumns = {
  id: te.id,
  entryDate: te.entryDate,
  startTime: te.startTime,
  endTime: te.endTime,
  durationSeconds: te.durationSeconds,
  description: te.description,
  isBillable: te.isBillable,
  isIdle: te.isIdle,
  source: te.source,
  userId: users.id,
  userName,
  avatarUrl: users.avatarUrl,
  projectId: te.projectId,
  projectName: projects.name,
  projectColor: projects.color,
};

export async function getTimeDetails(
  scope: ReportScope,
  f: TimeFilters,
  opts: { page: number; sort: DetailsSortField; dir: SortDirection },
): Promise<TimeDetailsReport> {
  const empty = { rows: [], page: opts.page, pageSize: REPORT_PAGE_SIZE, total: 0, totalSeconds: 0 };
  if (scope.userIds.length === 0) return empty;
  const where = whereFor(scope, f);

  const [rows, [agg]] = await Promise.all([
    db
      .select(detailsColumns)
      .from(te)
      .innerJoin(users, eq(users.id, te.userId))
      .leftJoin(projects, eq(projects.id, te.projectId))
      .where(where)
      .orderBy(...detailsOrder(opts.sort, opts.dir))
      .limit(REPORT_PAGE_SIZE)
      .offset((opts.page - 1) * REPORT_PAGE_SIZE),
    db.select({ total: entryCount, totalSeconds }).from(te).where(where),
  ]);

  return {
    rows: rows.map(
      (r): DetailsRow => ({
        ...r,
        startTime: r.startTime?.toISOString() ?? null,
        endTime: r.endTime?.toISOString() ?? null,
      }),
    ),
    page: opts.page,
    pageSize: REPORT_PAGE_SIZE,
    total: agg?.total ?? 0,
    totalSeconds: agg?.totalSeconds ?? 0,
  };
}

// ─── By Day ─────────────────────────────────────────────────────────────────

/** One row per calendar date in the range (empty days are zero-filled). */
export async function getTimeByDay(scope: ReportScope, f: TimeFilters): Promise<TimeByDayReport> {
  const raw =
    scope.userIds.length === 0
      ? []
      : await db
          .select({ date: te.entryDate, ...aggregates })
          .from(te)
          .where(whereFor(scope, f))
          .groupBy(te.entryDate)
          .orderBy(asc(te.entryDate));

  const byDate = new Map(raw.map(({ date, ...a }) => [date, a]));
  const rows: ByDayRow[] = [];
  for (let d = f.from; d <= f.to; d = addDaysToDateKey(d, 1)) {
    const a = byDate.get(d);
    rows.push({ date: d, ...(a ? toTotals(a) : EMPTY_TOTALS) });
  }
  return { rows, totals: sumTotals(raw) };
}

// ─── Export ─────────────────────────────────────────────────────────────────

export async function countTimeEntries(scope: ReportScope, f: TimeFilters): Promise<number> {
  if (scope.userIds.length === 0) return 0;
  const [row] = await db.select({ n: entryCount }).from(te).where(whereFor(scope, f));
  return row?.n ?? 0;
}

/** Rows for CSV export, oldest first. Caller enforces the row limit. */
export async function listTimeEntriesForExport(scope: ReportScope, f: TimeFilters, limit: number) {
  if (scope.userIds.length === 0) return [];
  return db
    .select({
      entryDate: te.entryDate,
      userName,
      projectName: projects.name,
      description: te.description,
      startTime: te.startTime,
      endTime: te.endTime,
      durationSeconds: te.durationSeconds,
      isBillable: te.isBillable,
      isIdle: te.isIdle,
      source: te.source,
    })
    .from(te)
    .innerJoin(users, eq(users.id, te.userId))
    .leftJoin(projects, eq(projects.id, te.projectId))
    .where(whereFor(scope, f))
    .orderBy(asc(te.entryDate), sql`${te.startTime} asc nulls last`, asc(userName), asc(te.id))
    .limit(limit);
}

// ─── Filter options ─────────────────────────────────────────────────────────

/**
 * Options for the filter bar. Users: the viewer's allowed list. Projects:
 * Admin/Manager → every org project; Employee → projects they are a member of
 * or have logged time on (so archived/left projects still appear in history).
 */
export async function getReportFilterOptions(
  actor: Actor,
  allowedUserIds: string[],
): Promise<ReportFilterOptions> {
  const projectConditions: SQL[] = [eq(projects.organizationId, actor.organizationId)];
  if (actor.role === 'employee') {
    const memberOf = db
      .select({ id: projectMembers.projectId })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.organizationId, actor.organizationId),
          eq(projectMembers.userId, actor.id),
        ),
      );
    const loggedOn = db
      .selectDistinct({ id: te.projectId })
      .from(te)
      .where(and(eq(te.organizationId, actor.organizationId), eq(te.userId, actor.id)));
    projectConditions.push(
      or(inArray(projects.id, memberOf), inArray(projects.id, loggedOn)) as SQL,
    );
  }

  const [userRows, projectRows] = await Promise.all([
    allowedUserIds.length === 0
      ? []
      : db
          .select({ id: users.id, name: userName, isActive: users.isActive })
          .from(users)
          .where(and(eq(users.organizationId, actor.organizationId), inArray(users.id, allowedUserIds)))
          .orderBy(asc(userName)),
    db
      .select({ id: projects.id, name: projects.name, color: projects.color, status: projects.status })
      .from(projects)
      .where(and(...projectConditions))
      .orderBy(asc(projects.name)),
  ]);

  return { users: userRows, projects: projectRows };
}
