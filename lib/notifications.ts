import 'server-only';

import { db, type DbExecutor } from '@/lib/db';
import {
  notifications,
  type JsonObject,
  type Notification,
  type NotificationType,
} from '@/lib/db/schema';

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
