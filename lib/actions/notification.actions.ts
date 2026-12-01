'use server';

import { and, eq } from 'drizzle-orm';

import { runAction } from '@/lib/actions/result';
import { db } from '@/lib/db';
import { notifications } from '@/lib/db/schema';
import { NotFoundError } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import {
  markNotificationReadSchema,
  type MarkNotificationReadInput,
} from '@/lib/validations/notification';
import type { ActionResult } from '@/types';

/**
 * Notification Server Actions. Every write is scoped to the caller as
 * recipient — another user's notification id behaves as "not found".
 */

export async function markNotificationRead(
  input: MarkNotificationReadInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const { id } = markNotificationReadSchema.parse(input);
    const scope = and(
      eq(notifications.id, id),
      eq(notifications.organizationId, actor.organizationId),
      eq(notifications.recipientId, actor.id),
    );
    const [row] = await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(and(scope, eq(notifications.isRead, false)))
      .returning({ id: notifications.id });
    if (row) return row;
    // Already read is fine (idempotent); a foreign or missing id is not.
    const [existing] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(scope)
      .limit(1);
    if (!existing) throw new NotFoundError('Notification not found');
    return existing;
  });
}

export async function markAllNotificationsRead(): Promise<ActionResult<{ updated: number }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const rows = await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(
          eq(notifications.organizationId, actor.organizationId),
          eq(notifications.recipientId, actor.id),
          eq(notifications.isRead, false),
        ),
      )
      .returning({ id: notifications.id });
    return { updated: rows.length };
  });
}
