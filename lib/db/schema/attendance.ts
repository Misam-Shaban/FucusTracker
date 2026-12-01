import { relations, sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, pgTable, text, unique } from 'drizzle-orm/pg-core';

import { createdAt, inList, organizationIdColumn, tstz, updatedAt, uuidPk } from './columns';
import { organizations, users } from './users';

export const ATTENDANCE_STATUSES = [
  'present',
  'late',
  'absent',
  'half_day',
  'holiday',
  'weekend',
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const AWAY_REASONS = ['break', 'meeting', 'personal', 'other'] as const;
export type AwayReason = (typeof AWAY_REASONS)[number];

// ─── attendance_records (one row per user per day) ──────────────────────────
export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    recordDate: date('record_date', { mode: 'string' }).notNull(), // user-local
    clockInAt: tstz('clock_in_at'),
    clockOutAt: tstz('clock_out_at'),
    status: text('status', { enum: ATTENDANCE_STATUSES }).notNull().default('present'),
    lateMinutes: integer('late_minutes').notNull().default(0),
    earlyMinutes: integer('early_minutes').notNull().default(0),
    totalWorkedSeconds: integer('total_worked_seconds').notNull().default(0),
    notes: text('notes'),
    correctedBy: text('corrected_by'), // manager/admin who fixed
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('attendance_records_user_date_unique').on(t.userId, t.recordDate),
    index('attendance_records_org_date_status_idx').on(t.organizationId, t.recordDate, t.status),
    check('attendance_records_status_check', sql`${t.status} IN (${inList(ATTENDANCE_STATUSES)})`),
    check(
      'attendance_records_clock_order_check',
      sql`${t.clockInAt} IS NULL OR ${t.clockOutAt} IS NULL OR ${t.clockOutAt} >= ${t.clockInAt}`,
    ),
  ],
);

// ─── away_entries (manual away time; auto-idle lives in time_entries) ───────
export const awayEntries = pgTable(
  'away_entries',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    entryDate: date('entry_date', { mode: 'string' }).notNull(),
    startTime: tstz('start_time').notNull(),
    endTime: tstz('end_time').notNull(),
    durationSeconds: integer('duration_seconds').notNull(),
    reason: text('reason', { enum: AWAY_REASONS }).notNull(),
    notes: text('notes'),
    createdAt: createdAt(),
  },
  (t) => [
    index('away_entries_user_date_idx').on(t.userId, t.entryDate),
    check('away_entries_reason_check', sql`${t.reason} IN (${inList(AWAY_REASONS)})`),
    check('away_entries_time_order_check', sql`${t.endTime} > ${t.startTime}`),
    check('away_entries_duration_check', sql`${t.durationSeconds} >= 0`),
  ],
);

// ─── holidays ───────────────────────────────────────────────────────────────
export const holidays = pgTable(
  'holidays',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    name: text('name').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    isRecurringYearly: boolean('is_recurring_yearly').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [unique('holidays_org_date_unique').on(t.organizationId, t.date)],
);

export const attendanceRecordsRelations = relations(attendanceRecords, ({ one }) => ({
  user: one(users, { fields: [attendanceRecords.userId], references: [users.id] }),
}));

export const awayEntriesRelations = relations(awayEntries, ({ one }) => ({
  user: one(users, { fields: [awayEntries.userId], references: [users.id] }),
}));

export type AttendanceRecord = typeof attendanceRecords.$inferSelect;
export type AwayEntry = typeof awayEntries.$inferSelect;
export type Holiday = typeof holidays.$inferSelect;
