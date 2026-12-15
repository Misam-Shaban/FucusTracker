'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { runAction } from '@/lib/actions/result';
import {
  banClerkUser,
  createOrgInvitation,
  syncClerkName,
  syncClerkOrgRole,
  unbanClerkUser,
} from '@/lib/clerk-admin';
import { db } from '@/lib/db';
import { auditLogs, users, type User } from '@/lib/db/schema';
import { ForbiddenError, NotFoundError } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import {
  getUserInOrg,
  hasOtherActiveAdmin,
  isActiveManagerOrAdmin,
} from '@/lib/queries/users.queries';
import {
  inviteUserSchema,
  updateSelfSchema,
  updateUserAdminSchema,
  userIdSchema,
  type InviteUserInput,
  type UpdateSelfInput,
  type UpdateUserAdminInput,
} from '@/lib/validations/user';
import type { ActionResult } from '@/types';

/** Team → Users mutations (modules/team-users.md). */

function revalidateUserPages(userId?: string) {
  revalidatePath('/team/users');
  if (userId) revalidatePath(`/team/users/${userId}`);
}

async function requireTargetInOrg(actor: User, userId: string): Promise<User> {
  const target = await getUserInOrg(actor.organizationId, userIdSchema.parse(userId));
  if (!target) throw new NotFoundError('User not found');
  return target;
}

/**
 * Invite by email via Clerk Organizations. The `users` row is created later by
 * the `organizationMembership.created` webhook from the invitation metadata.
 * Managers may only invite employees (defaulting to themselves as manager).
 */
export async function inviteUser(
  input: InviteUserInput,
): Promise<ActionResult<{ invitationId: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin', 'manager']);
    const data = inviteUserSchema.parse(input);

    if (actor.role === 'manager' && data.role !== 'employee') {
      throw new ForbiddenError('Managers can only invite employees');
    }
    const managerId = data.managerId ?? (actor.role === 'manager' ? actor.id : undefined);
    if (managerId && !(await isActiveManagerOrAdmin(actor.organizationId, managerId))) {
      throw new ForbiddenError('Manager must be an active manager or admin');
    }

    const result = await createOrgInvitation({
      organizationId: actor.organizationId,
      inviterUserId: actor.id,
      email: data.email,
      role: data.role,
      metadata: {
        fullName: data.fullName,
        managerId,
        department: data.department || undefined,
        designation: data.designation || undefined,
        weeklyCapacityHours: data.weeklyCapacityHours,
      },
    });
    revalidateUserPages();
    return result;
  });
}

/** Admin full edit, with last-admin protection and manager validation. */
export async function updateUserAdmin(
  userId: string,
  input: UpdateUserAdminInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    const target = await requireTargetInOrg(actor, userId);
    const data = updateUserAdminSchema.parse(input);
    if (Object.keys(data).length === 0) return { id: target.id };

    if (data.managerId !== undefined && data.managerId !== null) {
      if (data.managerId === target.id) throw new ForbiddenError('A user cannot manage themselves');
      if (!(await isActiveManagerOrAdmin(actor.organizationId, data.managerId))) {
        throw new ForbiddenError('Manager must be an active manager or admin');
      }
    }

    const roleChanged = data.role !== undefined && data.role !== target.role;

    await db.transaction(async (tx) => {
      if (roleChanged && target.role === 'admin' && target.isActive) {
        if (!(await hasOtherActiveAdmin(actor.organizationId, target.id, tx))) {
          throw new ForbiddenError('Cannot demote the last active admin');
        }
      }
      await tx
        .update(users)
        .set(data)
        .where(and(eq(users.organizationId, actor.organizationId), eq(users.id, target.id)));
      if (roleChanged) {
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.id,
          action: 'user.role_change',
          targetType: 'user',
          targetId: target.id,
          metadata: { from: target.role, to: data.role },
        });
      }
    });

    if (roleChanged && data.role) {
      await syncClerkOrgRole(actor.organizationId, target.id, data.role);
    }
    revalidateUserPages(target.id);
    return { id: target.id };
  });
}

/** Self edit — basic fields only (name, phone, avatar, timezone). */
export async function updateSelf(input: UpdateSelfInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const data = updateSelfSchema.parse(input);
    if (Object.keys(data).length === 0) return { id: actor.id };

    await db
      .update(users)
      .set(data)
      .where(and(eq(users.organizationId, actor.organizationId), eq(users.id, actor.id)));

    if (data.fullName && data.fullName !== actor.fullName) {
      await syncClerkName(actor.id, data.fullName);
    }
    // The dashboard layout provides the user's timezone to every page.
    revalidatePath('/', 'layout');
    revalidateUserPages(actor.id);
    return { id: actor.id };
  });
}

/** Soft-deactivate + Clerk ban. Last active admin and self are protected. */
export async function deactivateUser(userId: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    const target = await requireTargetInOrg(actor, userId);
    if (target.id === actor.id) throw new ForbiddenError('You cannot deactivate yourself');
    if (!target.isActive) return { id: target.id };

    if (
      target.role === 'admin' &&
      !(await hasOtherActiveAdmin(actor.organizationId, target.id))
    ) {
      throw new ForbiddenError('Cannot deactivate the last active admin');
    }

    // Ban first: if Clerk fails, the user stays active in both places.
    await banClerkUser(target.id);
    await db
      .update(users)
      .set({ isActive: false })
      .where(and(eq(users.organizationId, actor.organizationId), eq(users.id, target.id)));

    revalidateUserPages(target.id);
    return { id: target.id };
  });
}

/** Re-activate + Clerk unban. */
export async function reactivateUser(userId: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    const target = await requireTargetInOrg(actor, userId);
    if (target.isActive) return { id: target.id };

    await unbanClerkUser(target.id);
    await db
      .update(users)
      .set({ isActive: true })
      .where(and(eq(users.organizationId, actor.organizationId), eq(users.id, target.id)));

    revalidateUserPages(target.id);
    return { id: target.id };
  });
}
