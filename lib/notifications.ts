import 'server-only';

import { and, eq } from 'drizzle-orm';

import { db, type DbExecutor } from '@/lib/db';
import {
  notifications,
  type JsonObject,
  type Notification,
  type NotificationType,
} from '@/lib/db/schema';
import { NotFoundError } from '@/lib/errors';
import type { Actor } from '@/lib/permissions';

export type CreateNotificationInput = {
  organizationId: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  actorId?: string | null;
  body?: string | null;
  link?: string | null;
  metadata?: JsonObject | null;
};

/** Insert one in-app notification. Pass `executor` to join an existing transaction. */
export async function createNotification(
  input: CreateNotificationInput,
  executor: DbExecutor = db,
): Promise<Notification> {
  const [row] = await executor.insert(notifications).values(input).returning();
  if (!row) throw new Error('Failed to create notification');
  return row;
}

/** Same notification to several recipients (e.g. all admins). Skips the actor. */
export async function createNotifications(
  base: Omit<CreateNotificationInput, 'recipientId'>,
  recipientIds: readonly string[],
  executor: DbExecutor = db,
): Promise<Notification[]> {
  const unique = [...new Set(recipientIds)].filter((id) => id !== base.actorId);
  if (unique.length === 0) return [];
  return executor
    .insert(notifications)
    .values(unique.map((recipientId) => ({ ...base, recipientId })))
    .returning();
}

// ─── Mark read (shared by the REST routes and the Server Actions) ───────────
// Every write is scoped to the caller as recipient — another user's
// notification id behaves as "not found".

/** Mark one of the caller's notifications read. Idempotent for already-read rows. */
export async function markNotificationReadFor(actor: Actor, id: string): Promise<{ id: string }> {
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
}

/** Mark all of the caller's unread notifications read. */
export async function markAllNotificationsReadFor(actor: Actor): Promise<{ updated: number }> {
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
}
