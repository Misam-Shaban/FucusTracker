import { z } from 'zod';

import { ROLES } from '@/lib/db/schema/users';
import { isValidTimeZone } from '@/lib/week';

/**
 * Team → Users validation (modules/team-users.md §10).
 * Shared by Server Actions (authoritative) and client forms (UX only).
 */

const timezone = z.string().refine(isValidTimeZone, 'Invalid timezone');

export const roleSchema = z.enum(ROLES);

export const inviteUserSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  fullName: z.string().trim().min(2).max(80),
  role: roleSchema,
  managerId: z.string().min(1).optional(),
  department: z.string().trim().max(50).optional(),
  designation: z.string().trim().max(50).optional(),
  weeklyCapacityHours: z.number().int().min(1).max(80).default(40),
});
export type InviteUserInput = z.input<typeof inviteUserSchema>;

export const updateUserAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  role: roleSchema.optional(),
  managerId: z.string().min(1).nullable().optional(),
  department: z.string().trim().max(50).nullable().optional(),
  designation: z.string().trim().max(50).nullable().optional(),
  employeeId: z.string().trim().max(20).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  timezone: timezone.optional(),
  weeklyCapacityHours: z.number().int().min(1).max(80).optional(),
  workingDays: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .refine((d) => new Set(d).size === d.length, 'Duplicate days')
    .optional(),
});
export type UpdateUserAdminInput = z.input<typeof updateUserAdminSchema>;

export const updateSelfSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(20).nullable().optional(),
  avatarUrl: z.string().url().nullable().optional(),
  timezone: timezone.optional(),
});
export type UpdateSelfInput = z.input<typeof updateSelfSchema>;

/** Clerk user IDs (`user_xxx`). Kept loose: seed users use `user_seed_*`. */
export const userIdSchema = z.string().min(1).max(100);

export const listUsersQuerySchema = z.object({
  status: z.enum(['active', 'inactive', 'all']).default('all'),
  q: z.string().trim().max(100).optional(),
});
