import 'server-only';

import { and, asc, count, desc, eq, isNull } from 'drizzle-orm';

import { db, type DbExecutor } from '@/lib/db';
import { activityCategories, agentApiKeys, categoryRules, organizations } from '@/lib/db/schema';
import { NotFoundError } from '@/lib/errors';
import type { AgentKeyItem, CategoryItem, OrgSettings } from '@/types/settings';

/** Settings reads (modules/settings.md). Always scoped to the caller's org. */

/** Postgres `time` → `HH:MM`. */
const hhmm = (t: string) => t.slice(0, 5);

export async function getOrgSettings(organizationId: string): Promise<OrgSettings> {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!org) throw new NotFoundError('Organization not found');
  return {
    id: org.id,
    name: org.name,
    timezone: org.timezone,
    weekStartDay: org.weekStartDay,
    officeStartTime: hhmm(org.officeStartTime),
    officeEndTime: hhmm(org.officeEndTime),
    gracePeriodMinutes: org.gracePeriodMinutes,
    lunchStartTime: hhmm(org.lunchStartTime),
    lunchEndTime: hhmm(org.lunchEndTime),
    defaultWorkingDays: [...org.defaultWorkingDays].sort((a, b) => a - b),
    defaultWeeklyCapacityHours: org.defaultWeeklyCapacityHours,
    screenshotEnabled: org.screenshotEnabled,
    screenshotIntervalMinutes: org.screenshotIntervalMinutes,
    screenshotRetentionDays: org.screenshotRetentionDays,
    sensitivePatterns: org.sensitivePatterns,
    updatedAt: org.updatedAt.toISOString(),
  };
}

export async function listCategoriesWithRules(organizationId: string): Promise<CategoryItem[]> {
  const [cats, rules] = await Promise.all([
    db
      .select()
      .from(activityCategories)
      .where(eq(activityCategories.organizationId, organizationId))
      .orderBy(desc(activityCategories.isDefault), asc(activityCategories.name)),
    db
      .select()
      .from(categoryRules)
      .where(eq(categoryRules.organizationId, organizationId))
      .orderBy(asc(categoryRules.createdAt)),
  ]);
  return cats.map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    productivityType: c.productivityType,
    isDefault: c.isDefault,
    createdAt: c.createdAt.toISOString(),
    rules: rules
      .filter((r) => r.categoryId === c.id)
      .map((r) => ({
        id: r.id,
        categoryId: r.categoryId,
        matchType: r.matchType,
        matchValue: r.matchValue,
        createdAt: r.createdAt.toISOString(),
      })),
  }));
}

export async function getCategoryInOrg(organizationId: string, id: string, ex: DbExecutor = db) {
  const [row] = await ex
    .select()
    .from(activityCategories)
    .where(and(eq(activityCategories.organizationId, organizationId), eq(activityCategories.id, id)))
    .limit(1);
  return row;
}

const activeKeyWhere = (organizationId: string, userId: string) =>
  and(
    eq(agentApiKeys.organizationId, organizationId),
    eq(agentApiKeys.userId, userId),
    isNull(agentApiKeys.revokedAt),
  );

/** The user's own non-revoked keys, newest first. Never exposes the hash. */
export async function listActiveAgentKeys(organizationId: string, userId: string): Promise<AgentKeyItem[]> {
  const rows = await db
    .select({
      id: agentApiKeys.id,
      keyPrefix: agentApiKeys.keyPrefix,
      deviceName: agentApiKeys.deviceName,
      lastUsedAt: agentApiKeys.lastUsedAt,
      createdAt: agentApiKeys.createdAt,
    })
    .from(agentApiKeys)
    .where(activeKeyWhere(organizationId, userId))
    .orderBy(desc(agentApiKeys.createdAt));
  return rows.map((k) => ({
    ...k,
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    createdAt: k.createdAt.toISOString(),
  }));
}

export async function countActiveAgentKeys(organizationId: string, userId: string, ex: DbExecutor = db): Promise<number> {
  const [row] = await ex.select({ n: count() }).from(agentApiKeys).where(activeKeyWhere(organizationId, userId));
  return row?.n ?? 0;
}
