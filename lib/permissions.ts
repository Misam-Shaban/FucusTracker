import 'server-only';

import type { Role, User } from '@/lib/db/schema';
import { ForbiddenError } from '@/lib/errors';
import { getUserManagerId } from '@/lib/queries/users.queries';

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
