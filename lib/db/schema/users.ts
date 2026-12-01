import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  smallint,
  text,
  time,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

import { createdAt, inList, tstz, updatedAt } from './columns';

export const ROLES = ['admin', 'manager', 'employee'] as const;
export type Role = (typeof ROLES)[number];

// ─── organizations ──────────────────────────────────────────────────────────
// Cache of the Clerk organization + org-level settings. PK is the Clerk org ID,
// so this table has no `organization_id` column (RLS uses `id`).
export const organizations = pgTable(
  'organizations',
  {
    id: text('id').primaryKey(), // Clerk org ID (org_xxx)
    name: text('name').notNull(),
    slug: text('slug').unique(),
    timezone: text('timezone').notNull().default('Asia/Karachi'),
    weekStartDay: smallint('week_start_day').notNull().default(1), // v1: Monday only
    officeStartTime: time('office_start_time').notNull().default('09:00'),
    officeEndTime: time('office_end_time').notNull().default('18:00'),
    gracePeriodMinutes: smallint('grace_period_minutes').notNull().default(15),
    lunchStartTime: time('lunch_start_time').notNull().default('13:00'),
    lunchEndTime: time('lunch_end_time').notNull().default('14:00'),
    screenshotEnabled: boolean('screenshot_enabled').notNull().default(true),
    screenshotIntervalMinutes: smallint('screenshot_interval_minutes').notNull().default(10),
    screenshotRetentionDays: smallint('screenshot_retention_days').notNull().default(30),
    defaultWeeklyCapacityHours: smallint('default_weekly_capacity_hours').notNull().default(40),
    // Working days given to new members (0=Sun..6=Sat). Existing users keep their own.
    defaultWorkingDays: smallint('default_working_days')
      .array()
      .notNull()
      .default(sql`'{1,2,3,4,5}'::smallint[]`),
    sensitivePatterns: text('sensitive_patterns')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check('organizations_week_start_day_check', sql`${t.weekStartDay} BETWEEN 0 AND 6`)],
);

// ─── users ──────────────────────────────────────────────────────────────────
// Mirror of the Clerk user. PK is the Clerk user ID. `role` is the app's
// single source of truth for authorization.
export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(), // Clerk user ID (user_xxx)
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    fullName: text('full_name'),
    avatarUrl: text('avatar_url'),
    role: text('role', { enum: ROLES }).notNull().default('employee'),
    managerId: text('manager_id').references((): AnyPgColumn => users.id, {
      onDelete: 'set null',
    }),
    department: text('department'),
    designation: text('designation'),
    employeeId: text('employee_id'),
    phone: text('phone'),
    timezone: text('timezone').notNull().default('Asia/Karachi'),
    weeklyCapacityHours: smallint('weekly_capacity_hours').notNull().default(40),
    workingDays: smallint('working_days')
      .array()
      .notNull()
      .default(sql`'{1,2,3,4,5}'::smallint[]`),
    isActive: boolean('is_active').notNull().default(true),
    joinedAt: tstz('joined_at').notNull().defaultNow(),
    lastActiveAt: tstz('last_active_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('users_org_role_idx').on(t.organizationId, t.role),
    index('users_org_manager_idx').on(t.organizationId, t.managerId),
    index('users_org_active_idx').on(t.organizationId, t.isActive),
    check('users_role_check', sql`${t.role} IN (${inList(ROLES)})`),
    check('users_not_own_manager_check', sql`${t.managerId} IS NULL OR ${t.managerId} <> ${t.id}`),
  ],
);

export const organizationsRelations = relations(organizations, ({ many }) => ({
  users: many(users),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [users.organizationId],
    references: [organizations.id],
  }),
  manager: one(users, {
    fields: [users.managerId],
    references: [users.id],
    relationName: 'manager_reports',
  }),
  directReports: many(users, { relationName: 'manager_reports' }),
}));

export type Organization = typeof organizations.$inferSelect;
export type NewOrganization = typeof organizations.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
