import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

import { createdAt, inList, organizationIdColumn, tstz, updatedAt, uuidPk } from './columns';
import { projects, tasks } from './projects';
import { organizations, users } from './users';

export const TIMESHEET_STATUSES = ['draft', 'submitted', 'approved', 'rejected'] as const;
export type TimesheetStatus = (typeof TIMESHEET_STATUSES)[number];

export const TIME_ENTRY_SOURCES = ['manual', 'timer', 'desktop_agent'] as const;
export type TimeEntrySource = (typeof TIME_ENTRY_SOURCES)[number];

// DATE columns are read/written as 'yyyy-MM-dd' strings (user-local), see lib/week.ts.

// ─── timesheets (weekly container) ──────────────────────────────────────────
export const timesheets = pgTable(
  'timesheets',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    weekStartDate: date('week_start_date', { mode: 'string' }).notNull(), // Monday (user-local)
    status: text('status', { enum: TIMESHEET_STATUSES }).notNull().default('draft'),
    totalSeconds: integer('total_seconds').notNull().default(0), // denormalized
    submittedAt: tstz('submitted_at'),
    approvedBy: text('approved_by'),
    approvedAt: tstz('approved_at'),
    rejectionReason: text('rejection_reason'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('timesheets_user_week_unique').on(t.userId, t.weekStartDate),
    index('timesheets_org_week_status_idx').on(t.organizationId, t.weekStartDate, t.status),
    check('timesheets_status_check', sql`${t.status} IN (${inList(TIMESHEET_STATUSES)})`),
    check('timesheets_total_seconds_check', sql`${t.totalSeconds} >= 0`),
  ],
);

// ─── time_entries ───────────────────────────────────────────────────────────
export const timeEntries = pgTable(
  'time_entries',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    projectId: uuid('project_id').references(() => projects.id), // null for idle entries
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }), // reserved
    entryDate: date('entry_date', { mode: 'string' }).notNull(), // user-local date
    startTime: tstz('start_time'),
    endTime: tstz('end_time'),
    durationSeconds: integer('duration_seconds').notNull(),
    description: text('description').notNull().default(''),
    isBillable: boolean('is_billable').notNull().default(false),
    isIdle: boolean('is_idle').notNull().default(false),
    source: text('source', { enum: TIME_ENTRY_SOURCES }).notNull().default('manual'),
    weekStartDate: date('week_start_date', { mode: 'string' }).notNull(), // Monday
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('time_entries_user_week_idx').on(t.userId, t.weekStartDate),
    index('time_entries_org_week_idx').on(t.organizationId, t.weekStartDate),
    index('time_entries_user_date_idx').on(t.userId, t.entryDate),
    // Per-project totals (project list / detail `loggedSeconds`) — avoids a seq scan per project.
    index('time_entries_project_idx').on(t.projectId),
    check('time_entries_source_check', sql`${t.source} IN (${inList(TIME_ENTRY_SOURCES)})`),
    check('time_entries_duration_check', sql`${t.durationSeconds} >= 0`),
    check('time_entries_description_length_check', sql`char_length(${t.description}) <= 500`),
    check(
      'time_entries_time_order_check',
      sql`${t.startTime} IS NULL OR ${t.endTime} IS NULL OR ${t.endTime} >= ${t.startTime}`,
    ),
    // No-overlap per user per day is enforced at app level (02-database-schema.md).
  ],
);

export const timesheetsRelations = relations(timesheets, ({ one }) => ({
  user: one(users, { fields: [timesheets.userId], references: [users.id] }),
}));

export const timeEntriesRelations = relations(timeEntries, ({ one }) => ({
  user: one(users, { fields: [timeEntries.userId], references: [users.id] }),
  project: one(projects, { fields: [timeEntries.projectId], references: [projects.id] }),
  task: one(tasks, { fields: [timeEntries.taskId], references: [tasks.id] }),
}));

export type Timesheet = typeof timesheets.$inferSelect;
export type NewTimesheet = typeof timesheets.$inferInsert;
export type TimeEntry = typeof timeEntries.$inferSelect;
export type NewTimeEntry = typeof timeEntries.$inferInsert;
