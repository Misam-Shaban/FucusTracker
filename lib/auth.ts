import 'server-only';

import { auth } from '@clerk/nextjs/server';
import { and, eq } from 'drizzle-orm';
import { cache } from 'react';

import { db } from '@/lib/db';
import { users, type User } from '@/lib/db/schema';
import { ForbiddenError, UnauthenticatedError } from '@/lib/errors';

/**
 * Session helpers (Clerk). Authorization rules live in lib/permissions.ts.
 * `userId` / `orgId` ALWAYS come from the Clerk session — never from the client.
 */

export type CurrentUser = User;

/** Clerk session IDs, or throws UnauthenticatedError (no session / no active org). */
export async function requireAuth(): Promise<{ userId: string; orgId: string }> {
  const { userId, orgId } = await auth();
  if (!userId) throw new UnauthenticatedError();
  if (!orgId) throw new UnauthenticatedError('No active organization');
  return { userId, orgId };
}

/**
 * The signed-in user's DB row (DB `role` is the source of truth).
 * Cached per request. Throws ForbiddenError if the user has no row in the
 * active org (webhook not yet received) or is deactivated.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const { userId, orgId } = await requireAuth();
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, orgId)))
    .limit(1);
  if (!user || !user.isActive) throw new ForbiddenError('User not found or inactive');
  return user;
});
