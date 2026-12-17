import { relations, sql } from 'drizzle-orm';
import { boolean, check, index, jsonb, pgTable, text } from 'drizzle-orm/pg-core';

import { createdAt, inList, organizationIdColumn, tstz, uuidPk } from './columns';
import { organizations, users } from './users';

export const NOTIFICATION_TYPES = [
  'timesheet_submitted',
  'timesheet_approved',
  'timesheet_rejected',
  'timesheet_unlocked',
  'user_invited',
  'user_joined',
  'attendance_corrected',
  'project_member_added',
  // Legacy agent API keys (removed); kept so historical rows stay valid.
  'agent_key_generated',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const AUDIT_TARGET_TYPES = [
  'timesheet',
  'user',
  'time_entry',
  'attendance_record',
  'organization',
  'activity_category',
  // Legacy agent API keys (removed); kept so historical audit rows stay valid.
  'agent_api_key',
  'agent_device',
] as const;
export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];

export type JsonObject = { [key: string]: unknown };

// ─── notifications ──────────────────────────────────────────────────────────
export const notifications = pgTable(
  'notifications',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    recipientId: text('recipient_id')
      .notNull()
      .references(() => users.id),
    actorId: text('actor_id'), // who triggered
    type: text('type', { enum: NOTIFICATION_TYPES }).notNull(),
    title: text('title').notNull(),
    body: text('body'),
    link: text('link'), // e.g. '/team/timesheet-approvals?week=...'
    metadata: jsonb('metadata').$type<JsonObject>(),
    isRead: boolean('is_read').notNull().default(false),
    readAt: tstz('read_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_recipient_read_created_idx').on(
      t.recipientId,
      t.isRead,
      t.createdAt.desc(),
    ),
    check('notifications_type_check', sql`${t.type} IN (${inList(NOTIFICATION_TYPES)})`),
  ],
);

// ─── audit_logs (minimal — unlock / role changes) ───────────────────────────
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    actorId: text('actor_id').notNull(),
    action: text('action').notNull(), // 'timesheet.unlock', 'user.role_change', ...
    targetType: text('target_type', { enum: AUDIT_TARGET_TYPES }).notNull(),
    targetId: text('target_id').notNull(),
    metadata: jsonb('metadata').$type<JsonObject>(),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_logs_org_created_idx').on(t.organizationId, t.createdAt.desc()),
    check('audit_logs_target_type_check', sql`${t.targetType} IN (${inList(AUDIT_TARGET_TYPES)})`),
  ],
);

export const notificationsRelations = relations(notifications, ({ one }) => ({
  recipient: one(users, { fields: [notifications.recipientId], references: [users.id] }),
}));

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
