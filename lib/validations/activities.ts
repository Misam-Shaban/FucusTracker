import { z } from 'zod';

import { PRODUCTIVITY_TYPES_LIST } from '@/lib/agent/constants';
import { checkRange, csvList } from '@/lib/validations/reports';
import { dateKeySchema } from '@/lib/validations/time-entry';

/** Computer Activities + Desktop Agent validation (modules/reports-computer-activities.md §11). */

// ─── Agent ingest ───────────────────────────────────────────────────────────

export const MAX_SAMPLES_PER_SYNC = 100;
export const MAX_SCREENSHOTS_PER_SYNC = 20;
/** Decoded JPEG limit. */
export const MAX_SCREENSHOT_BYTES = 500 * 1024;
/** Samples with more idle seconds than this are idle (§9 "Idle Time"). */
export const IDLE_THRESHOLD_SECONDS = 30;

const isoDateTime = z.iso.datetime({ offset: true });

/** Stored as the app name when the agent can't detect it (e.g. Linux Wayland). */
export const UNKNOWN_APP = 'unknown';

// The desktop agent sends explicit nulls for values it doesn't have (e.g. no
// domain when a non-browser app is focused), so null is treated as "absent".
// One null must never fail the whole batch.
export const agentSampleSchema = z.object({
  // There is no safe default for a timestamp: ingest rejects just that sample.
  sampleAt: isoDateTime.nullable(),
  activeApp: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .nullable()
    .transform((v) => v ?? UNKNOWN_APP),
  activeWindowTitle: z
    .string()
    .max(500)
    .nullish()
    .transform((v) => v ?? ''),
  activeDomain: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .nullish()
    .transform((v) => v ?? undefined),
  isIdle: z
    .boolean()
    .nullable()
    .transform((v) => v ?? false),
  idleSeconds: z
    .number()
    .int()
    .min(0)
    .max(60)
    .nullish()
    .transform((v) => v ?? 0),
});
export type AgentSampleInput = z.output<typeof agentSampleSchema>;

export const agentScreenshotSchema = z.object({
  capturedAt: isoDateTime,
  // The 500KB limit (MAX_SCREENSHOT_BYTES) is enforced per screenshot during
  // ingest, so an oversized one is rejected on its own and the rest of the batch
  // (samples, other screenshots) is still accepted (AG-07). Here we only bound it
  // by the sync request-body limit (16MB).
  base64: z.string().min(1).max(16 * 1024 * 1024),
  width: z.number().int().positive().max(20_000),
  height: z.number().int().positive().max(20_000),
});
export type AgentScreenshotInput = z.output<typeof agentScreenshotSchema>;

export const agentSyncSchema = z.object({
  samples: z.array(agentSampleSchema).max(MAX_SAMPLES_PER_SYNC).default([]),
  screenshots: z.array(agentScreenshotSchema).max(MAX_SCREENSHOTS_PER_SYNC).nullish(),
});
export type AgentSyncInput = z.output<typeof agentSyncSchema>;

// ─── Categories (used by Settings in Phase 8; defined here per §11) ─────────

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(50),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  productivityType: z.enum(PRODUCTIVITY_TYPES_LIST),
});

export const categoryRuleSchema = z.object({
  categoryId: z.string().uuid(),
  matchType: z.enum(['app', 'domain', 'title_keyword']),
  matchValue: z.string().trim().min(1).max(200),
});

// ─── Report filters ─────────────────────────────────────────────────────────

export const UNCATEGORIZED = 'uncategorized';
export const SITES_APPS_KINDS = ['apps', 'sites', 'both'] as const;
export type SitesAppsKind = (typeof SITES_APPS_KINDS)[number];

export const SCREENSHOTS_PAGE_SIZE = 48;
/** Rows returned by Sites & Apps (sorted by time desc). */
export const SITES_APPS_LIMIT = 500;

const rangeUsers = z.object({
  from: dateKeySchema,
  to: dateKeySchema,
  users: csvList(z.string().min(1).max(100)),
});

/** Category id, or `uncategorized` for samples with no category. */
const categoryParam = z.union([z.string().uuid(), z.literal(UNCATEGORIZED)]).optional();

export const activitiesFiltersSchema = rangeUsers.superRefine(checkRange);
export type ActivitiesFilters = z.output<typeof activitiesFiltersSchema>;

export const sitesAppsQuerySchema = rangeUsers
  .extend({ category: categoryParam, kind: z.enum(SITES_APPS_KINDS).default('both') })
  .superRefine(checkRange);
export type SitesAppsQuery = z.output<typeof sitesAppsQuerySchema>;

export const screenshotsQuerySchema = rangeUsers
  .extend({ page: z.coerce.number().int().min(1).max(10_000).default(1) })
  .superRefine(checkRange);
export type ScreenshotsQuery = z.output<typeof screenshotsQuerySchema>;

export const screenshotUrlQuerySchema = z.object({
  id: z.string().uuid(),
  download: z.enum(['1', 'true']).optional(),
});
