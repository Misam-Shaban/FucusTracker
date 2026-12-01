import 'server-only';

import { and, count, desc, eq, type SQL } from 'drizzle-orm';

import { db } from '@/lib/db';
import { notifications, users } from '@/lib/db/schema';
import type { Actor } from '@/lib/permissions';
import type { NotificationsQuery } from '@/lib/validations/notification';
import type { NotificationItem, NotificationList } from '@/types/notifications';

/**
 * Notification reads. Strictly recipient-scoped: a user only ever sees rows
 * where `recipient_id` is themselves, in their active org — regardless of role.
 */

function ownScope(actor: Actor, unreadOnly = false): SQL | undefined {
  return and(
    eq(notifications.organizationId, actor.organizationId),
    eq(notifications.recipientId, actor.id),
    unreadOnly ? eq(notifications.isRead, false) : undefined,
  );
}

export async function countUnreadNotifications(actor: Actor): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(ownScope(actor, true));
  return row?.n ?? 0;
}

async function selectNotifications(
  actor: Actor,
  opts: { unreadOnly: boolean; limit: number; offset: number },
): Promise<NotificationItem[]> {
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      link: notifications.link,
      isRead: notifications.isRead,
      createdAt: notifications.createdAt,
      actorName: users.fullName,
      actorEmail: users.email,
    })
    .from(notifications)
    .leftJoin(
      users,
      and(eq(users.id, notifications.actorId), eq(users.organizationId, notifications.organizationId)),
    )
    .where(ownScope(actor, opts.unreadOnly))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(opts.limit)
    .offset(opts.offset);
  return rows.map(({ actorEmail, ...r }) => ({
    ...r,
    actorName: r.actorName ?? actorEmail ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listNotifications(
  actor: Actor,
  q: NotificationsQuery,
): Promise<NotificationList> {
  const [items, [totalRow], unreadCount] = await Promise.all([
    selectNotifications(actor, {
      unreadOnly: q.unreadOnly,
      limit: q.pageSize,
      offset: (q.page - 1) * q.pageSize,
    }),
    db.select({ n: count() }).from(notifications).where(ownScope(actor, q.unreadOnly)),
    countUnreadNotifications(actor),
  ]);
  return { items, total: totalRow?.n ?? 0, page: q.page, pageSize: q.pageSize, unreadCount };
}

/** Last `limit` unread notifications + the unread total (dashboard preview). */
export async function getNotificationsPreview(actor: Actor, limit = 3) {
  const [items, unreadCount] = await Promise.all([
    selectNotifications(actor, { unreadOnly: true, limit, offset: 0 }),
    countUnreadNotifications(actor),
  ]);
  return { items, unreadCount };
}
