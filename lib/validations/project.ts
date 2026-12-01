import { z } from 'zod';

import { PROJECT_MEMBER_ROLES, PROJECT_STATUSES } from '@/lib/db/schema/projects';

/**
 * Projects validation (modules/projects.md §10).
 * Shared by Server Actions (authoritative) and client forms (UX only).
 */

const name = z.string().trim().min(2).max(80);
const code = z
  .string()
  .trim()
  .min(2)
  .max(8)
  .regex(/^[A-Z0-9]+$/, 'Uppercase letters and digits only');
const description = z.string().trim().max(500);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Hex color like #3b82f6');
const budgetHours = z.number().int().positive();

export const projectSchema = z.object({
  name,
  code: code.optional(),
  description: description.optional(),
  color: color.default('#3b82f6'),
  isBillableDefault: z.boolean().default(false),
  budgetHours: budgetHours.optional(),
  memberIds: z.array(z.string().min(1)).max(200).optional(),
});
export type ProjectInput = z.input<typeof projectSchema>;

/** PATCH semantics: omitted = unchanged, null = cleared. */
export const updateProjectSchema = z.object({
  name: name.optional(),
  code: code.nullable().optional(),
  description: description.nullable().optional(),
  color: color.optional(),
  isBillableDefault: z.boolean().optional(),
  budgetHours: budgetHours.nullable().optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
});
export type UpdateProjectInput = z.input<typeof updateProjectSchema>;

export const projectIdSchema = z.string().uuid();

export const addMemberSchema = z.object({
  userId: z.string().min(1).max(100),
  roleInProject: z.enum(PROJECT_MEMBER_ROLES).default('member'),
});
export type AddMemberInput = z.input<typeof addMemberSchema>;

export const listProjectsQuerySchema = z.object({
  status: z.enum([...PROJECT_STATUSES, 'all']).default('all'),
});
