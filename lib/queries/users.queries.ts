import 'server-only';

import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';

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
