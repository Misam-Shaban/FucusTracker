import { z } from 'zod';

import type { CategoryMatchType, ProductivityType } from '@/lib/db/schema';
import { isValidTimeZone } from '@/lib/week';

/**
 * Settings validation (modules/settings.md §5, §9). Shared by Server Actions
 * (authoritative) and client forms (UX only). Value lists are restated here
 * (type-checked against the schema) so client components don't pull drizzle.
 */

export const MATCH_TYPE_VALUES = ['app', 'domain', 'title_keyword'] as const satisfies readonly CategoryMatchType[];
export const MATCH_TYPE_LABELS: Record<CategoryMatchType, string> = {
  app: 'App',
  domain: 'Domain',
  title_keyword: 'Title keyword',
};
export const PRODUCTIVITY_VALUES = ['productive', 'neutral', 'unproductive'] as const satisfies readonly ProductivityType[];

export const MAX_SENSITIVE_PATTERNS = 50;
export const MAX_ACTIVE_AGENT_KEYS = 5;

/** `HH:MM` 24h (seconds from Postgres `time` are stripped before validation). */
export const hhmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a valid time (HH:MM)');

export const timezoneSchema = z.string().trim().refine(isValidTimeZone, 'Invalid timezone');

const weekdaysSchema = z
  .array(z.number().int().min(0).max(6))
  .max(7)
  .refine((d) => new Set(d).size === d.length, 'Duplicate days');

/** Field rules without cross-field refinements — forms `.pick()` from this. */
export const orgSettingsFieldsSchema = z
  .object({
    timezone: timezoneSchema.optional(),
    weekStartDay: z.number().int().min(0).max(6).optional(),
    officeStartTime: hhmmSchema.optional(),
    officeEndTime: hhmmSchema.optional(),
    gracePeriodMinutes: z.number().int().min(0).max(60).optional(),
    lunchStartTime: hhmmSchema.optional(),
    lunchEndTime: hhmmSchema.optional(),
    defaultWorkingDays: weekdaysSchema.optional(),
    defaultWeeklyCapacityHours: z.number().int().min(1).max(80).optional(),
    screenshotEnabled: z.boolean().optional(),
    screenshotIntervalMinutes: z.number().int().min(5).max(30).optional(),
    screenshotRetentionDays: z.number().int().min(7).max(90).optional(),
    sensitivePatterns: z
      .array(z.string().trim().min(1).max(100))
      .max(MAX_SENSITIVE_PATTERNS, `At most ${MAX_SENSITIVE_PATTERNS} patterns`)
      .optional(),
  })
  .strict();

/** Patch semantics: every field optional. Pairwise ordering is re-checked in the action against stored values. */
export const orgSettingsSchema = orgSettingsFieldsSchema
  .refine((d) => !(d.officeStartTime && d.officeEndTime) || d.officeStartTime < d.officeEndTime, {
    message: 'Office end must be after start',
    path: ['officeEndTime'],
  })
  .refine((d) => !(d.lunchStartTime && d.lunchEndTime) || d.lunchStartTime < d.lunchEndTime, {
    message: 'Lunch end must be after start',
    path: ['lunchEndTime'],
  });
export type OrgSettingsInput = z.input<typeof orgSettingsSchema>;

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex color like #3b82f6');

export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50),
  color: colorSchema,
  productivityType: z.enum(PRODUCTIVITY_VALUES),
});
export type CategoryInput = z.input<typeof categorySchema>;

export const updateCategorySchema = categorySchema.partial();
export type UpdateCategoryInput = z.input<typeof updateCategorySchema>;

export const uuidSchema = z.uuid();

export const categoryRuleSchema = z
  .object({
    categoryId: z.uuid(),
    matchType: z.enum(MATCH_TYPE_VALUES),
    matchValue: z.string().trim().min(1, 'Value is required').max(200),
  })
  .transform((r) => {
    if (r.matchType !== 'domain') return r;
    // Domains are matched case-insensitively on the host only.
    const host = r.matchValue.toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0] ?? '';
    return { ...r, matchValue: host };
  })
  .refine((r) => r.matchValue.length > 0, { message: 'Value is required', path: ['matchValue'] });
export type CategoryRuleInput = z.input<typeof categoryRuleSchema>;

export const generateAgentKeySchema = z.object({
  deviceName: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => v || undefined),
});
export type GenerateAgentKeyInput = z.input<typeof generateAgentKeySchema>;
