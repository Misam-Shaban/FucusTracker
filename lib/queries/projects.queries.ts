import 'server-only';

import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';

import { db } from '@/lib/db';
import { projectMembers, projects, timeEntries, users, type User } from '@/lib/db/schema';
import { projectEditableBy } from '@/lib/permissions';
import type { ProjectDetail, ProjectListItem } from '@/types/team';

type Actor = Pick<User, 'id' | 'organizationId' | 'role'>;

const toHours = (seconds: number) => Math.round((seconds / 3600) * 10) / 10;

// Correlated subqueries: Drizzle renders column refs unqualified inside a select
// list, so qualify by hand (`pm` / `te` aliases vs. the outer "projects").
const memberCountSql = sql<number>`(
  select count(*)::int from ${projectMembers} pm
  where pm.project_id = ${projects}.id
)`;

const loggedSecondsSql = sql<number>`(
  select coalesce(sum(te.duration_seconds), 0)::int from ${timeEntries} te
  where te.project_id = ${projects}.id and te.is_idle = false
)`;

const baseColumns = {
  id: projects.id,
  organizationId: projects.organizationId,
  name: projects.name,
  code: projects.code,
  description: projects.description,
  color: projects.color,
  status: projects.status,
  isBillableDefault: projects.isBillableDefault,
  budgetHours: projects.budgetHours,
  createdBy: projects.createdBy,
  createdAt: projects.createdAt,
  memberCount: memberCountSql,
  loggedSeconds: loggedSecondsSql,
};

/** Project row by id within the org (any status), or undefined. */
export async function getProjectInOrg(organizationId: string, projectId: string) {
  const [row] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.organizationId, organizationId), eq(projects.id, projectId)))
    .limit(1);
  return row;
}

/** Map of projectId → actor's role, for the actor's memberships in the org. */
async function getActorMemberships(actor: Actor) {
  const rows = await db
    .select({ projectId: projectMembers.projectId, role: projectMembers.roleInProject })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.organizationId, actor.organizationId),
        eq(projectMembers.userId, actor.id),
      ),
    );
  return new Map(rows.map((r) => [r.projectId, r.role]));
}

/**
 * Role-scoped project list (modules/projects.md §6).
 * Admin/Manager → all projects in org. Employee → projects they're a member of.
 */
export async function listProjects(
  actor: Actor,
  filters: { status: 'active' | 'archived' | 'completed' | 'all' },
): Promise<ProjectListItem[]> {
  const conditions: SQL[] = [eq(projects.organizationId, actor.organizationId)];
  if (filters.status !== 'all') conditions.push(eq(projects.status, filters.status));
  if (actor.role === 'employee') {
    // Membership filter as a subquery so this read doesn't wait on getActorMemberships.
    conditions.push(
      inArray(
        projects.id,
        db
          .select({ id: projectMembers.projectId })
          .from(projectMembers)
          .where(
            and(
              eq(projectMembers.organizationId, actor.organizationId),
              eq(projectMembers.userId, actor.id),
            ),
          ),
      ),
    );
  }

  // Independent reads: one DB round trip instead of two.
  const [memberships, rows] = await Promise.all([
    getActorMemberships(actor),
    db
      .select(baseColumns)
      .from(projects)
      .where(and(...conditions))
      .orderBy(asc(projects.status), asc(projects.name)),
  ]);
  if (rows.length === 0) return [];

  const memberRows = await db
    .select({
      projectId: projectMembers.projectId,
      userId: users.id,
      fullName: users.fullName,
      avatarUrl: users.avatarUrl,
    })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(
      and(
        eq(projectMembers.organizationId, actor.organizationId),
        inArray(
          projectMembers.projectId,
          rows.map((r) => r.id),
        ),
        eq(users.isActive, true),
      ),
    )
    .orderBy(asc(users.fullName));

  const membersByProject = new Map<string, ProjectListItem['members']>();
  for (const { projectId, ...m } of memberRows) {
    const list = membersByProject.get(projectId) ?? [];
    list.push(m);
    membersByProject.set(projectId, list);
  }

  return rows.map(({ loggedSeconds, organizationId: _org, ...p }) => ({
    ...p,
    createdAt: p.createdAt.toISOString(),
    totalHoursLogged: toHours(loggedSeconds),
    members: membersByProject.get(p.id) ?? [],
    canEdit: projectEditableBy(actor, p, memberships.get(p.id) ?? null),
  }));
}

/**
 * Single project + members + stats. Returns null if not found in the org or
 * not visible to the actor (employees: members only).
 */
export async function getProjectDetail(
  actor: Actor,
  projectId: string,
): Promise<ProjectDetail | null> {
  const [row] = await db
    .select(baseColumns)
    .from(projects)
    .where(and(eq(projects.organizationId, actor.organizationId), eq(projects.id, projectId)))
    .limit(1);
  if (!row) return null;

  const members = await db
    .select({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      avatarUrl: users.avatarUrl,
      roleInProject: projectMembers.roleInProject,
      isActive: users.isActive,
    })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(
      and(
        eq(projectMembers.organizationId, actor.organizationId),
        eq(projectMembers.projectId, projectId),
      ),
    )
    .orderBy(asc(projectMembers.roleInProject), asc(users.fullName)); // lead < member

  const actorRole = members.find((m) => m.userId === actor.id)?.roleInProject ?? null;
  if (actor.role === 'employee' && actorRole === null) return null;

  const entryScope: SQL[] = [
    eq(timeEntries.organizationId, actor.organizationId),
    eq(timeEntries.projectId, projectId),
  ];
  // Employees only see their own entries in the recent list.
  const recentScope =
    actor.role === 'employee' ? [...entryScope, eq(timeEntries.userId, actor.id)] : entryScope;

  const [[last], recentEntries] = await Promise.all([
    db
      .select({
        lastEntryAt: sql<Date | null>`max(coalesce(${timeEntries.startTime}, ${timeEntries.createdAt}))`,
      })
      .from(timeEntries)
      .where(and(...entryScope)),
    db
      .select({
        id: timeEntries.id,
        userId: timeEntries.userId,
        userName: users.fullName,
        entryDate: timeEntries.entryDate,
        durationSeconds: timeEntries.durationSeconds,
        description: timeEntries.description,
      })
      .from(timeEntries)
      .leftJoin(users, eq(users.id, timeEntries.userId))
      .where(and(...recentScope))
      .orderBy(desc(timeEntries.entryDate), desc(timeEntries.startTime))
      .limit(10),
  ]);

  const { loggedSeconds, organizationId: _org, ...p } = row;
  const totalHoursLogged = toHours(loggedSeconds);
  const lastEntryAt = last?.lastEntryAt ? new Date(last.lastEntryAt).toISOString() : null;

  return {
    ...p,
    createdAt: p.createdAt.toISOString(),
    totalHoursLogged,
    canEdit: projectEditableBy(actor, p, actorRole),
    members,
    stats: {
      totalHoursLogged,
      budgetHours: p.budgetHours,
      budgetUsedPct:
        p.budgetHours && p.budgetHours > 0
          ? Math.round((totalHoursLogged / p.budgetHours) * 1000) / 10
          : null,
      activeMembers: members.filter((m) => m.isActive).length,
      lastEntryAt,
    },
    recentEntries,
  };
}
