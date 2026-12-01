import { relations, sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { createdAt, inList, organizationIdColumn, tstz, updatedAt, uuidPk } from './columns';
import { organizations, users } from './users';

export const PROJECT_STATUSES = ['active', 'archived', 'completed'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_MEMBER_ROLES = ['member', 'lead'] as const;
export type ProjectMemberRole = (typeof PROJECT_MEMBER_ROLES)[number];

export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;

// ─── projects ───────────────────────────────────────────────────────────────
export const projects = pgTable(
  'projects',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    name: text('name').notNull(),
    code: text('code'), // short code, unique per org (NULLs allowed)
    description: text('description'),
    color: text('color').notNull().default('#3b82f6'),
    status: text('status', { enum: PROJECT_STATUSES }).notNull().default('active'),
    isBillableDefault: boolean('is_billable_default').notNull().default(false),
    budgetHours: integer('budget_hours'),
    createdBy: text('created_by').notNull(), // Clerk user ID
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('projects_org_status_idx').on(t.organizationId, t.status),
    unique('projects_org_code_unique').on(t.organizationId, t.code),
    check('projects_status_check', sql`${t.status} IN (${inList(PROJECT_STATUSES)})`),
    check('projects_budget_hours_check', sql`${t.budgetHours} IS NULL OR ${t.budgetHours} >= 0`),
  ],
);

// ─── project_members ────────────────────────────────────────────────────────
export const projectMembers = pgTable(
  'project_members',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    roleInProject: text('role_in_project', { enum: PROJECT_MEMBER_ROLES })
      .notNull()
      .default('member'),
    addedAt: tstz('added_at').notNull().defaultNow(),
  },
  (t) => [
    unique('project_members_project_user_unique').on(t.projectId, t.userId),
    index('project_members_user_idx').on(t.userId),
    check(
      'project_members_role_check',
      sql`${t.roleInProject} IN (${inList(PROJECT_MEMBER_ROLES)})`,
    ),
  ],
);

// ─── tasks (SCHEMA ONLY — no API/UI/seed in v1) ─────────────────────────────
export const tasks = pgTable(
  'tasks',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status', { enum: TASK_STATUSES }).notNull().default('todo'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('tasks_project_idx').on(t.projectId),
    check('tasks_status_check', sql`${t.status} IN (${inList(TASK_STATUSES)})`),
  ],
);

export const projectsRelations = relations(projects, ({ many }) => ({
  members: many(projectMembers),
  tasks: many(tasks),
}));

export const projectMembersRelations = relations(projectMembers, ({ one }) => ({
  project: one(projects, { fields: [projectMembers.projectId], references: [projects.id] }),
  user: one(users, { fields: [projectMembers.userId], references: [users.id] }),
}));

export const tasksRelations = relations(tasks, ({ one }) => ({
  project: one(projects, { fields: [tasks.projectId], references: [projects.id] }),
}));

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectMember = typeof projectMembers.$inferSelect;
export type NewProjectMember = typeof projectMembers.$inferInsert;
