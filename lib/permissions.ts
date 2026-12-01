import 'server-only';

import type { Project, ProjectMemberRole, Role, TimesheetStatus, User } from '@/lib/db/schema';
import { ForbiddenError } from '@/lib/errors';
import { getProjectMemberRole } from '@/lib/queries/project-members.queries';
import { getUserManagerId, listOrgUserIds } from '@/lib/queries/users.queries';
import { isEditableStatus } from '@/lib/timesheet';

export { getCurrentUser, requireAuth, type CurrentUser } from '@/lib/auth';
export type { Role } from '@/lib/db/schema';

/**
 * Authorization helpers (03-roles-permissions.md).
 * RLS is only a backstop; these checks are the primary gate. All lookups are
 * scoped to the actor's organization.
 */

/** Minimal user shape the checks need (any `users` row satisfies it). */
export type Actor = Pick<User, 'id' | 'organizationId' | 'role'>;

export function hasRole(user: Actor, allowed: readonly Role[]): boolean {
  return allowed.includes(user.role);
}

/** Throws ForbiddenError unless `user.role` is in `allowed`. */
export function requireRole(user: Actor, allowed: readonly Role[]): void {
  if (!hasRole(user, allowed)) throw new ForbiddenError();
}

/** True if `employeeId` reports directly to `managerId` within `organizationId`. */
export async function isDirectReport(
  managerId: string,
  employeeId: string,
  organizationId: string,
): Promise<boolean> {
  if (managerId === employeeId) return false;
  const employeeManagerId = await getUserManagerId(organizationId, employeeId);
  return employeeManagerId === managerId;
}

/** True if `userId` has a row in `organizationId` (active or not). */
async function isUserInOrg(organizationId: string, userId: string): Promise<boolean> {
  return (await getUserManagerId(organizationId, userId)) !== undefined;
}

/** Self → yes. Admin → anyone in org. Manager → direct reports. */
export async function canViewUser(viewer: Actor, targetUserId: string): Promise<boolean> {
  if (viewer.id === targetUserId) return true;
  if (viewer.role === 'admin') return isUserInOrg(viewer.organizationId, targetUserId);
  if (viewer.role === 'manager') {
    return isDirectReport(viewer.id, targetUserId, viewer.organizationId);
  }
  return false;
}

/** Only admins may approve their own timesheet; managers approve direct reports. */
export async function canApproveTimesheet(
  approver: Actor,
  timesheetUserId: string,
): Promise<boolean> {
  if (approver.id === timesheetUserId) return approver.role === 'admin';
  if (approver.role === 'admin') return isUserInOrg(approver.organizationId, timesheetUserId);
  if (approver.role === 'manager') {
    return isDirectReport(approver.id, timesheetUserId, approver.organizationId);
  }
  return false;
}

// ─── Attendance (modules/attendance.md §2, §9) ──────────────────────────────

/**
 * Correct attendance: Admin → anyone in the org (incl. self); Manager → direct
 * reports only ("Manager corrects own record → blocked, must use Admin");
 * Employee → never (they request a correction).
 */
export async function canCorrectAttendance(actor: Actor, targetUserId: string): Promise<boolean> {
  if (actor.role === 'admin') return isUserInOrg(actor.organizationId, targetUserId);
  if (actor.role === 'manager') {
    return isDirectReport(actor.id, targetUserId, actor.organizationId);
  }
  return false;
}

// ─── Projects (modules/projects.md §2)──────────────────────────────────────

type ProjectRef = Pick<Project, 'id' | 'organizationId' | 'createdBy'>;

/** Pure rule: admin/manager see every project in the org; employees only their own. */
export function projectVisibleTo(viewer: Actor, isMember: boolean): boolean {
  return viewer.role === 'admin' || viewer.role === 'manager' || isMember;
}

/** Pure rule: admin edits any; manager edits projects they created or lead. */
export function projectEditableBy(
  actor: Actor,
  project: Pick<Project, 'createdBy'>,
  actorRoleInProject: ProjectMemberRole | null,
): boolean {
  if (actor.role === 'admin') return true;
  if (actor.role === 'manager') {
    return project.createdBy === actor.id || actorRoleInProject === 'lead';
  }
  return false;
}

export async function canViewProject(viewer: Actor, project: ProjectRef): Promise<boolean> {
  if (project.organizationId !== viewer.organizationId) return false;
  if (viewer.role !== 'employee') return true;
  const role = await getProjectMemberRole(viewer.organizationId, project.id, viewer.id);
  return projectVisibleTo(viewer, role !== null);
}

/** Edit / archive / manage members. */
export async function canEditProject(actor: Actor, project: ProjectRef): Promise<boolean> {
  if (project.organizationId !== actor.organizationId) return false;
  if (actor.role === 'admin') return true;
  if (actor.role !== 'manager') return false;
  if (project.createdBy === actor.id) return true;
  const role = await getProjectMemberRole(actor.organizationId, project.id, actor.id);
  return projectEditableBy(actor, project, role);
}

// ─── TimeSheet (modules/timesheet.md §2) ────────────────────────────────────

/**
 * Pure rule: may `actor` create/edit/delete entries owned by `ownerId` in a week
 * whose timesheet has `status`?
 * - Employee: own entries, only while draft/rejected.
 * - Manager: own or direct reports' entries until approved (approved → unlock first).
 * - Admin: anyone in the org, any status.
 */
export function entryEditableBy(
  actor: Actor,
  ownerId: string,
  status: TimesheetStatus,
  ownerIsDirectReport: boolean,
): boolean {
  if (actor.role === 'admin') return true;
  const isSelf = actor.id === ownerId;
  if (actor.role === 'manager') return (isSelf || ownerIsDirectReport) && status !== 'approved';
  return isSelf && isEditableStatus(status);
}

/** Async wrapper: resolves the direct-report relation when needed. Owner must be in actor's org. */
export async function canEditEntriesOf(
  actor: Actor,
  ownerId: string,
  status: TimesheetStatus,
): Promise<boolean> {
  if (actor.role === 'admin') return isUserInOrg(actor.organizationId, ownerId);
  const direct =
    actor.role === 'manager' && actor.id !== ownerId
      ? await isDirectReport(actor.id, ownerId, actor.organizationId)
      : false;
  return entryEditableBy(actor, ownerId, status, direct);
}

// ─── Reports (modules/reports-time.md §2, §6) ───────────────────────────────

/**
 * User IDs whose report data `user` may see: Employee → self; Manager → self +
 * direct reports; Admin → everyone in the org. Requested `users` filters are
 * intersected with this list (lib/reports/scope.ts) — never trusted directly.
 */
export async function getAllowedUserIds(user: Actor): Promise<string[]> {
  if (user.role === 'employee') return [user.id];
  if (user.role === 'manager') {
    const reports = await listOrgUserIds(user.organizationId, user.id);
    return [user.id, ...reports.filter((id) => id !== user.id)];
  }
  return listOrgUserIds(user.organizationId);
}
