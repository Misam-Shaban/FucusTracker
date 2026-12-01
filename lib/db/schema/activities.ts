import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { createdAt, inList, organizationIdColumn, tstz, uuidPk } from './columns';
import { organizations, users } from './users';

export const PRODUCTIVITY_TYPES = ['productive', 'neutral', 'unproductive'] as const;
export type ProductivityType = (typeof PRODUCTIVITY_TYPES)[number];

export const CATEGORY_MATCH_TYPES = ['app', 'domain', 'title_keyword'] as const;
export type CategoryMatchType = (typeof CATEGORY_MATCH_TYPES)[number];

// ─── activity_categories ────────────────────────────────────────────────────
export const activityCategories = pgTable(
  'activity_categories',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#64748b'),
    productivityType: text('productivity_type', { enum: PRODUCTIVITY_TYPES })
      .notNull()
      .default('neutral'),
    isDefault: boolean('is_default').notNull().default(false), // system-seeded, cannot delete
    createdAt: createdAt(),
  },
  (t) => [
    unique('activity_categories_org_name_unique').on(t.organizationId, t.name),
    check(
      'activity_categories_productivity_check',
      sql`${t.productivityType} IN (${inList(PRODUCTIVITY_TYPES)})`,
    ),
  ],
);

// ─── category_rules ─────────────────────────────────────────────────────────
export const categoryRules = pgTable(
  'category_rules',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => activityCategories.id, { onDelete: 'cascade' }),
    matchType: text('match_type', { enum: CATEGORY_MATCH_TYPES }).notNull(),
    matchValue: text('match_value').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('category_rules_org_match_type_idx').on(t.organizationId, t.matchType),
    check(
      'category_rules_match_type_check',
      sql`${t.matchType} IN (${inList(CATEGORY_MATCH_TYPES)})`,
    ),
  ],
);

// ─── activity_samples (Desktop Agent, 1-min chunks) ─────────────────────────
export const activitySamples = pgTable(
  'activity_samples',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    sampleAt: tstz('sample_at').notNull(), // chunk start (1-min granularity)
    activeWindowTitle: text('active_window_title').notNull().default(''), // filtered
    activeApp: text('active_app').notNull(),
    activeDomain: text('active_domain'),
    activeUrlPath: text('active_url_path'),
    isIdle: boolean('is_idle').notNull().default(false),
    idleSeconds: integer('idle_seconds').notNull().default(0),
    // Deleting a category leaves samples uncategorized (settings.md).
    categoryId: uuid('category_id').references(() => activityCategories.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
  },
  (t) => [
    // UNIQUE (not just indexed): agent ingest upserts on (user_id, sample_at).
    uniqueIndex('activity_samples_user_sample_at_unique').on(t.userId, t.sampleAt),
    index('activity_samples_org_sample_at_idx').on(t.organizationId, t.sampleAt),
    check('activity_samples_idle_seconds_check', sql`${t.idleSeconds} BETWEEN 0 AND 60`),
  ],
);

// ─── screenshots ────────────────────────────────────────────────────────────
// Storage: bucket `screenshots`, path {organization_id}/{user_id}/{YYYY-MM-DD}/{uuid}.jpg
export const screenshots = pgTable(
  'screenshots',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    capturedAt: tstz('captured_at').notNull(),
    storagePath: text('storage_path').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    activitySampleId: uuid('activity_sample_id').references(() => activitySamples.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
  },
  (t) => [
    index('screenshots_user_captured_at_idx').on(t.userId, t.capturedAt),
    index('screenshots_org_captured_at_idx').on(t.organizationId, t.capturedAt),
  ],
);

export const activityCategoriesRelations = relations(activityCategories, ({ many }) => ({
  rules: many(categoryRules),
}));

export const categoryRulesRelations = relations(categoryRules, ({ one }) => ({
  category: one(activityCategories, {
    fields: [categoryRules.categoryId],
    references: [activityCategories.id],
  }),
}));

export const activitySamplesRelations = relations(activitySamples, ({ one }) => ({
  user: one(users, { fields: [activitySamples.userId], references: [users.id] }),
  category: one(activityCategories, {
    fields: [activitySamples.categoryId],
    references: [activityCategories.id],
  }),
}));

export const screenshotsRelations = relations(screenshots, ({ one }) => ({
  user: one(users, { fields: [screenshots.userId], references: [users.id] }),
  activitySample: one(activitySamples, {
    fields: [screenshots.activitySampleId],
    references: [activitySamples.id],
  }),
}));

export type ActivityCategory = typeof activityCategories.$inferSelect;
export type CategoryRule = typeof categoryRules.$inferSelect;
export type ActivitySample = typeof activitySamples.$inferSelect;
export type NewActivitySample = typeof activitySamples.$inferInsert;
export type Screenshot = typeof screenshots.$inferSelect;
