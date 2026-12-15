import 'server-only';

import { randomUUID } from 'node:crypto';

import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { createCategoryMatcher } from '@/lib/agent/category-assign';
import { db } from '@/lib/db';
import {
  activitySamples,
  categoryRules,
  organizations,
  projectMembers,
  projects,
  screenshots,
  type NewActivitySample,
  type User,
} from '@/lib/db/schema';
import { NotFoundError } from '@/lib/errors';
import { removeScreenshot, screenshotStoragePath, uploadScreenshot } from '@/lib/storage';
import {
  IDLE_THRESHOLD_SECONDS,
  MAX_SCREENSHOT_BYTES,
  type AgentSyncInput,
} from '@/lib/validations/activities';
import { toDateKey } from '@/lib/week';

/** Desktop Agent config + batch ingest (modules/reports-computer-activities.md §5, §9). */

export type AgentConfig = {
  screenshotEnabled: boolean;
  screenshotIntervalMinutes: number;
  sensitivePatterns: string[];
  projectsAndKeywords: Array<{ projectId: string; name: string; keywords: string[] }>;
};

export type CountPair = { accepted: number; rejected: number };

export type AgentSyncResult = {
  accepted: number;
  rejected: number;
  samples: CountPair;
  screenshots: CountPair;
  /** Human-readable reasons for rejected items (capped). */
  errors: string[];
};

/** Samples/screenshots stamped further than this in the future are rejected (clock skew allowance). */
const MAX_FUTURE_SKEW_MS = 5 * 60_000;
const MAX_ERRORS = 20;
const MINUTE_MS = 60_000;

async function getOrgSettings(organizationId: string) {
  const [org] = await db
    .select({
      screenshotEnabled: organizations.screenshotEnabled,
      screenshotIntervalMinutes: organizations.screenshotIntervalMinutes,
      sensitivePatterns: organizations.sensitivePatterns,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!org) throw new NotFoundError('Organization not found');
  return org;
}

/**
 * Projects the agent may auto-track time against. Admin/Manager → every active
 * org project; Employee → active projects they are a member of.
 * The schema has no keywords column yet, so keywords = project name + code.
 */
async function listAgentProjects(user: User): Promise<AgentConfig['projectsAndKeywords']> {
  const conditions = [eq(projects.organizationId, user.organizationId), eq(projects.status, 'active')];
  if (user.role === 'employee') {
    const memberOf = db
      .select({ id: projectMembers.projectId })
      .from(projectMembers)
      .where(and(eq(projectMembers.organizationId, user.organizationId), eq(projectMembers.userId, user.id)));
    conditions.push(inArray(projects.id, memberOf));
  }
  const rows = await db
    .select({ id: projects.id, name: projects.name, code: projects.code })
    .from(projects)
    .where(and(...conditions))
    .orderBy(asc(projects.name));
  return rows.map((p) => ({
    projectId: p.id,
    name: p.name,
    keywords: [...new Set([p.name, p.code].filter((k): k is string => Boolean(k)).map((k) => k.toLowerCase()))],
  }));
}

export async function getAgentConfig(user: User): Promise<AgentConfig> {
  const [org, projectsAndKeywords] = await Promise.all([
    getOrgSettings(user.organizationId),
    listAgentProjects(user),
  ]);
  return {
    screenshotEnabled: org.screenshotEnabled,
    screenshotIntervalMinutes: org.screenshotIntervalMinutes,
    sensitivePatterns: org.sensitivePatterns,
    projectsAndKeywords,
  };
}

/** Strip an optional `data:` prefix and decode; null if not valid base64. */
function decodeBase64(input: string): Buffer | null {
  const b64 = input.replace(/^data:[^;,]+;base64,/, '').replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  return Buffer.from(b64, 'base64');
}

const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export async function ingestAgentSync(
  user: User,
  input: AgentSyncInput,
  now: Date = new Date(),
): Promise<AgentSyncResult> {
  const errors: string[] = [];
  const addError = (msg: string) => {
    if (errors.length < MAX_ERRORS) errors.push(msg);
  };
  const samples: CountPair = { accepted: 0, rejected: 0 };
  const shots: CountPair = { accepted: 0, rejected: 0 };
  const latestAllowed = now.getTime() + MAX_FUTURE_SKEW_MS;

  // ── Samples: minute-align, dedupe within the batch (last wins), categorize, upsert.
  const byMinute = new Map<number, AgentSyncInput['samples'][number]>();
  input.samples.forEach((s, i) => {
    if (s.sampleAt === null) {
      samples.rejected += 1;
      addError(`samples[${i}]: sampleAt is missing`);
      return;
    }
    const minute = Math.floor(Date.parse(s.sampleAt) / MINUTE_MS) * MINUTE_MS;
    if (minute > latestAllowed) {
      samples.rejected += 1;
      addError(`samples[${i}]: sampleAt is in the future`);
      return;
    }
    byMinute.set(minute, s);
    samples.accepted += 1;
  });

  if (byMinute.size > 0) {
    const rules = await db
      .select({
        categoryId: categoryRules.categoryId,
        matchType: categoryRules.matchType,
        matchValue: categoryRules.matchValue,
        createdAt: categoryRules.createdAt,
      })
      .from(categoryRules)
      .where(eq(categoryRules.organizationId, user.organizationId));
    const assign = createCategoryMatcher(rules);

    const rows: NewActivitySample[] = [...byMinute].map(([minute, s]) => ({
      organizationId: user.organizationId,
      userId: user.id,
      sampleAt: new Date(minute),
      activeApp: s.activeApp,
      activeWindowTitle: s.activeWindowTitle,
      activeDomain: s.activeDomain || null,
      activeUrlPath: null, // privacy: domain only, never the path
      isIdle: s.isIdle || s.idleSeconds > IDLE_THRESHOLD_SECONDS,
      idleSeconds: s.idleSeconds,
      categoryId: assign({ app: s.activeApp, domain: s.activeDomain, title: s.activeWindowTitle }),
    }));

    // Duplicate (user_id, sample_at) → last write wins.
    await db
      .insert(activitySamples)
      .values(rows)
      .onConflictDoUpdate({
        target: [activitySamples.userId, activitySamples.sampleAt],
        set: {
          organizationId: sql`excluded.organization_id`,
          activeApp: sql`excluded.active_app`,
          activeWindowTitle: sql`excluded.active_window_title`,
          activeDomain: sql`excluded.active_domain`,
          activeUrlPath: sql`excluded.active_url_path`,
          isIdle: sql`excluded.is_idle`,
          idleSeconds: sql`excluded.idle_seconds`,
          categoryId: sql`excluded.category_id`,
        },
      });
  }

  // ── Screenshots: validate → upload to Storage → insert metadata.
  const incoming = input.screenshots ?? [];
  if (incoming.length > 0) {
    const org = await getOrgSettings(user.organizationId);
    if (!org.screenshotEnabled) {
      shots.rejected = incoming.length;
      addError('screenshots: disabled by your organization admin');
    } else {
      const results = await Promise.all(
        incoming.map(async (shot, i) => {
          const capturedAt = new Date(shot.capturedAt);
          if (capturedAt.getTime() > latestAllowed) return `screenshots[${i}]: capturedAt is in the future`;
          const bytes = decodeBase64(shot.base64);
          if (!bytes) return `screenshots[${i}]: invalid base64`;
          if (bytes.length > MAX_SCREENSHOT_BYTES) return `screenshots[${i}]: larger than 500KB`;
          if (!isJpeg(bytes)) return `screenshots[${i}]: not a JPEG`;

          const id = randomUUID();
          const path = screenshotStoragePath(user.organizationId, user.id, toDateKey(capturedAt, user.timezone), id);
          try {
            await uploadScreenshot(path, bytes);
          } catch (error) {
            console.error('[agent/sync] screenshot upload failed:', error);
            return `screenshots[${i}]: storage upload failed`;
          }
          const minute = new Date(Math.floor(capturedAt.getTime() / MINUTE_MS) * MINUTE_MS);
          try {
            const [sample] = await db
              .select({ id: activitySamples.id })
              .from(activitySamples)
              .where(and(eq(activitySamples.userId, user.id), eq(activitySamples.sampleAt, minute)))
              .limit(1);
            await db.insert(screenshots).values({
              id,
              organizationId: user.organizationId,
              userId: user.id,
              capturedAt,
              storagePath: path,
              width: shot.width,
              height: shot.height,
              fileSizeBytes: bytes.length,
              activitySampleId: sample?.id ?? null,
            });
          } catch (error) {
            console.error('[agent/sync] screenshot insert failed:', error);
            await removeScreenshot(path);
            return `screenshots[${i}]: could not be saved`;
          }
          return null;
        }),
      );
      for (const err of results) {
        if (err) {
          shots.rejected += 1;
          addError(err);
        } else {
          shots.accepted += 1;
        }
      }
    }
  }

  return {
    accepted: samples.accepted + shots.accepted,
    rejected: samples.rejected + shots.rejected,
    samples,
    screenshots: shots,
    errors,
  };
}
