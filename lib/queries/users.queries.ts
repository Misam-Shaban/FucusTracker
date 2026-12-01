import 'server-only';

import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { db, type DbExecutor } from '@/lib/db';
import { projects, timeEntries, timesheets, users, type User } from '@/lib/db/schema';
import { getWeekStartDateKey } from '@/lib/week';
import type { UserDetail, UserListItem } from '@/types/team';

type Actor = Pick<User, 'id' | 'organizationId' | 'role'>;

/** `manager_id` of a user in the given org, or undefined if the user doesn't exist there. */
export async function getUserManagerId(
  organizationId: string,
  userId: string,
): Promise<string | null | undefined> {
  const [row] = await db
    .select({ managerId: users.managerId })
    .from(users)
    .where(and(eq(users.organizationId, organizationId), eq(users.id, userId)))
    .limit(1);
  return row?.managerId;
}

/** A user row in the org (active or not), or undefined. */
export async function getUserInOrg(
  organizationId: string,
  userId: string,
  ex: DbExecutor = db,
): Promise<User | undefined> {
  const [row] = await ex
    .select()
    .from(users)
    .where(and(eq(users.organizationId, organizationId), eq(users.id, userId)))
    .limit(1);
  return row;
}

/** True if `userId` is an active manager/admin in the org (valid `manager_id` target). */
export async function isActiveManagerOrAdmin(
  organizationId: string,
  userId: string,
  ex: DbExecutor = db,
): Promise<boolean> {
  const [row] = await ex
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.organizationId, organizationId),
        eq(users.id, userId),
        eq(users.isActive, true),
        inArray(users.role, ['manager', 'admin']),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Last-admin protection (03-roles-permissions.md): true if removing admin
 * rights from `userId` still leaves ≥ 1 active admin in the org.
 */
export async function hasOtherActiveAdmin(
  organizationId: string,
  userId: string,
  ex: DbExecutor = db,
): Promise<boolean> {
  const [row] = await ex
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(
      and(
        eq(users.organizationId, organizationId),
        eq(users.role, 'admin'),
        eq(users.isActive, true),
        ne(users.id, userId),
      ),
    );
  return (row?.n ?? 0) > 0;
}

const manager = alias(users, 'manager');

const listColumns = {
  id: users.id,
  email: users.email,
  fullName: users.fullName,
  avatarUrl: users.avatarUrl,
  role: users.role,
  managerId: users.managerId,
  managerName: manager.fullName,
  department: users.department,
  designation: users.designation,
  isActive: users.isActive,
  joinedAt: users.joinedAt,
};

function toListItem<T extends { joinedAt: Date }>(r: T): Omit<T, 'joinedAt'> & { joinedAt: string } {
  return { ...r, joinedAt: r.joinedAt.toISOString() };
}

/**
 * Role-scoped user list (modules/team-users.md §6).
 * Admin → everyone in org. Manager → direct reports. Employee → none (caller 403s).
 */
export async function listUsers(
  actor: Actor,
  filters: { status: 'active' | 'inactive' | 'all'; q?: string },
): Promise<UserListItem[]> {
  const conditions: SQL[] = [eq(users.organizationId, actor.organizationId)];
  if (actor.role === 'manager') conditions.push(eq(users.managerId, actor.id));
  else if (actor.role !== 'admin') return [];

  if (filters.status !== 'all') conditions.push(eq(users.isActive, filters.status === 'active'));
  if (filters.q) {
    const pattern = `%${filters.q.replace(/[%_\\]/g, '\\$&')}%`;
    const match = or(ilike(users.fullName, pattern), ilike(users.email, pattern));
    if (match) conditions.push(match);
  }

  const rows = await db
    .select(listColumns)
    .from(users)
    .leftJoin(manager, eq(manager.id, users.managerId))
    .where(and(...conditions))
    .orderBy(desc(users.isActive), asc(users.fullName), asc(users.email));
  return rows.map(toListItem);
}

/** Full profile + stats. Caller must have checked `canViewUser` first. */
export async function getUserDetail(
  organizationId: string,
  userId: string,
): Promise<Omit<UserDetail, 'permissions'> | null> {
  const [row] = await db
    .select({
      ...listColumns,
      employeeId: users.employeeId,
      phone: users.phone,
      timezone: users.timezone,
      weeklyCapacityHours: users.weeklyCapacityHours,
      workingDays: users.workingDays,
      lastActiveAt: users.lastActiveAt,
    })
    .from(users)
    .leftJoin(manager, eq(manager.id, users.managerId))
    .where(and(eq(users.organizationId, organizationId), eq(users.id, userId)))
    .limit(1);
  if (!row) return null;

  const weekStartDate = getWeekStartDateKey(new Date(), row.timezone);

  const [directReports, [week], [lastSheet], recentEntries] = await Promise.all([
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        isActive: users.isActive,
      })
      .from(users)
      .where(and(eq(users.organizationId, organizationId), eq(users.managerId, userId)))
      .orderBy(asc(users.fullName)),
    db
      .select({ seconds: sql<number>`coalesce(sum(${timeEntries.durationSeconds}), 0)::int` })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.organizationId, organizationId),
          eq(timeEntries.userId, userId),
          eq(timeEntries.weekStartDate, weekStartDate),
          eq(timeEntries.isIdle, false),
        ),
      ),
    db
      .select({
        weekStartDate: timesheets.weekStartDate,
        status: timesheets.status,
        submittedAt: timesheets.submittedAt,
      })
      .from(timesheets)
      .where(
        and(
          eq(timesheets.organizationId, organizationId),
          eq(timesheets.userId, userId),
          ne(timesheets.status, 'draft'),
        ),
      )
      .orderBy(desc(timesheets.weekStartDate))
      .limit(1),
    db
      .select({
        id: timeEntries.id,
        entryDate: timeEntries.entryDate,
        durationSeconds: timeEntries.durationSeconds,
        description: timeEntries.description,
        projectName: projects.name,
        projectColor: projects.color,
      })
      .from(timeEntries)
      .leftJoin(projects, eq(projects.id, timeEntries.projectId))
      .where(and(eq(timeEntries.organizationId, organizationId), eq(timeEntries.userId, userId)))
      .orderBy(desc(timeEntries.entryDate), desc(timeEntries.startTime))
      .limit(5),
  ]);

  return {
    ...toListItem(row),
    employeeId: row.employeeId,
    phone: row.phone,
    timezone: row.timezone,
    weeklyCapacityHours: row.weeklyCapacityHours,
    workingDays: row.workingDays,
    lastActiveAt: row.lastActiveAt?.toISOString() ?? null,
    directReports,
    stats: {
      weekStartDate,
      thisWeekSeconds: week?.seconds ?? 0,
      lastSubmission: lastSheet
        ? {
            weekStartDate: lastSheet.weekStartDate,
            status: lastSheet.status,
            submittedAt: lastSheet.submittedAt?.toISOString() ?? null,
          }
        : null,
      recentEntries,
    },
  };
}

/**
 * IDs of users in the org (active or not, so historical data stays reportable).
 * With `managerId`, only that manager's direct reports.
 */
export async function listOrgUserIds(organizationId: string, managerId?: string): Promise<string[]> {
  const conditions: SQL[] = [eq(users.organizationId, organizationId)];
  if (managerId) conditions.push(eq(users.managerId, managerId));
  const rows = await db.select({ id: users.id }).from(users).where(and(...conditions));
  return rows.map((r) => r.id);
}
