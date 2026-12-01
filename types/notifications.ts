import type { NotificationType } from '@/lib/db/schema';

/** Notification API shapes (JSON-safe: instants are ISO strings). */

export type NotificationItem = {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  isRead: boolean;
  createdAt: string;
  actorName: string | null;
};

/** GET /api/notifications */
export type NotificationList = {
  items: NotificationItem[];
  total: number;
  page: number;
  pageSize: number;
  unreadCount: number;
};

/** GET /api/notifications/count */
export type NotificationCount = { unread: number };
