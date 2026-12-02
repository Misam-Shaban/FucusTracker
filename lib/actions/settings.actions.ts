'use server';

import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { runAction } from '@/lib/actions/result';
import { generateAgentKey as mintAgentKey } from '@/lib/agent/keys';
import { db } from '@/lib/db';
import {
  activityCategories,
  agentApiKeys,
  auditLogs,
  categoryRules,
  organizations,
  users,
  type JsonObject,
} from '@/lib/db/schema';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  isUniqueViolation,
  NotFoundError,
} from '@/lib/errors';
import { createNotification } from '@/lib/notifications';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { countActiveAgentKeys, getCategoryInOrg, getOrgSettings } from '@/lib/queries/settings.queries';
import {
  MAX_ACTIVE_AGENT_KEYS,
  categoryRuleSchema,
  categorySchema,
  generateAgentKeySchema,
  orgSettingsSchema,
  updateCategorySchema,
  uuidSchema,
  type CategoryInput,
  type CategoryRuleInput,
  type GenerateAgentKeyInput,
  type OrgSettingsInput,
  type UpdateCategoryInput,
} from '@/lib/validations/settings';
import type { ActionResult } from '@/types';
import type { GeneratedAgentKey, OrgSettings } from '@/types/settings';

/** Settings mutations (modules/settings.md §7). */

async function requireAdmin() {
  const actor = await getCurrentUser();
  requireRole(actor, ['admin']);
  return actor;
}

// ─── Org settings ───────────────────────────────────────────────────────────

/**
 * Patch the org's settings (Admin). Ordering rules (office/lunch start < end)
 * are checked against the merged result, so sending only one side still works.
 * Office hours / timezone feed attendance and dashboards, so every page is
 * revalidated — statuses are recomputed on next view.
 */
export async function updateOrgSettings(input: OrgSettingsInput): Promise<ActionResult<OrgSettings>> {
  return runAction(async () => {
    const actor = await requireAdmin();
    const patch = orgSettingsSchema.parse(input);
    const current = await getOrgSettings(actor.organizationId);

    const changes: JsonObject = {};
    for (const [k, v] of Object.entries(patch)) {
      const before = current[k as keyof OrgSettings];
      if (JSON.stringify(before) !== JSON.stringify(v)) changes[k] = { from: before, to: v };
    }
    if (Object.keys(changes).length === 0) return current;

    const merged = { ...current, ...patch };
    if (merged.officeStartTime >= merged.officeEndTime) throw new BadRequestError('Office end must be after start');
    if (merged.lunchStartTime >= merged.lunchEndTime) throw new BadRequestError('Lunch end must be after start');
    if (merged.lunchStartTime < merged.officeStartTime || merged.lunchEndTime > merged.officeEndTime) {
      throw new BadRequestError('Lunch window must be within office hours');
    }

    const values = {
      ...patch,
      ...(patch.sensitivePatterns && {
        // Case-insensitive de-dupe, keep first spelling.
        sensitivePatterns: patch.sensitivePatterns.filter(
          (p, i, all) => all.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i,
        ),
      }),
      ...(patch.defaultWorkingDays && { defaultWorkingDays: [...patch.defaultWorkingDays].sort((a, b) => a - b) }),
    };

    await db.transaction(async (tx) => {
      await tx.update(organizations).set(values).where(eq(organizations.id, actor.organizationId));
      await tx.insert(auditLogs).values({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'organization.settings_update',
        targetType: 'organization',
        targetId: actor.organizationId,
        metadata: changes,
      });
    });

    revalidatePath('/', 'layout');
    return getOrgSettings(actor.organizationId);
  });
}

// ─── Agent API keys ─────────────────────────────────────────────────────────

/** Mint a key for the caller. Plaintext is returned ONCE; only the HMAC hash is stored. Max 5 active. */
export async function generateAgentKey(
  input: GenerateAgentKeyInput = {},
): Promise<ActionResult<GeneratedAgentKey>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const { deviceName } = generateAgentKeySchema.parse(input);
    const minted = mintAgentKey();

    const row = await db.transaction(async (tx) => {
      // Serialize concurrent generations for this user so the cap can't be raced past.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, actor.id)).for('update');
      if ((await countActiveAgentKeys(actor.organizationId, actor.id, tx)) >= MAX_ACTIVE_AGENT_KEYS) {
        throw new BadRequestError(`Max ${MAX_ACTIVE_AGENT_KEYS} keys. Revoke one before generating another.`);
      }
      const [created] = await tx
        .insert(agentApiKeys)
        .values({
          organizationId: actor.organizationId,
          userId: actor.id,
          keyHash: minted.keyHash,
          keyPrefix: minted.keyPrefix,
          deviceName: deviceName ?? null,
        })
        .returning();
      if (!created) throw new Error('Key insert returned no row');
      await tx.insert(auditLogs).values({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'agent_key.create',
        targetType: 'agent_api_key',
        targetId: created.id,
        metadata: { keyPrefix: created.keyPrefix, deviceName: created.deviceName },
      });
      await createNotification(
        {
          organizationId: actor.organizationId,
          recipientId: actor.id,
          actorId: actor.id,
          type: 'agent_key_generated',
          title: 'New desktop agent key generated',
          body: created.deviceName
            ? `Key ${created.keyPrefix}… for ${created.deviceName}`
            : `Key ${created.keyPrefix}…`,
          link: '/settings/desktop-agent',
          metadata: { keyId: created.id, keyPrefix: created.keyPrefix },
        },
        tx,
      );
      return created;
    });

    revalidatePath('/settings/desktop-agent');
    return {
      id: row.id,
      key: minted.key,
      keyPrefix: row.keyPrefix,
      deviceName: row.deviceName,
      lastUsedAt: null,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

/** Revoke one of the caller's own keys. Agents using it get 401 from then on. */
export async function revokeAgentKey(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const keyId = uuidSchema.parse(id);
    const [revoked] = await db
      .update(agentApiKeys)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(agentApiKeys.id, keyId),
          eq(agentApiKeys.organizationId, actor.organizationId),
          eq(agentApiKeys.userId, actor.id),
          isNull(agentApiKeys.revokedAt),
        ),
      )
      .returning({ id: agentApiKeys.id, keyPrefix: agentApiKeys.keyPrefix });
    if (!revoked) throw new NotFoundError('Key not found');

    await db.insert(auditLogs).values({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'agent_key.revoke',
      targetType: 'agent_api_key',
      targetId: revoked.id,
      metadata: { keyPrefix: revoked.keyPrefix },
    });
    revalidatePath('/settings/desktop-agent');
    return { id: revoked.id };
  });
}

// ─── Activity categories + rules ────────────────────────────────────────────

function revalidateCategories() {
  revalidatePath('/settings/org');
  revalidatePath('/reports/computer-activities', 'layout');
}

const duplicateName = () => new ConflictError('A category with this name already exists');

export async function createCategory(input: CategoryInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireAdmin();
    const data = categorySchema.parse(input);
    try {
      const [row] = await db
        .insert(activityCategories)
        .values({ ...data, organizationId: actor.organizationId, isDefault: false })
        .returning({ id: activityCategories.id });
      if (!row) throw new Error('Category insert returned no row');
      await db.insert(auditLogs).values({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'category.create',
        targetType: 'activity_category',
        targetId: row.id,
        metadata: data,
      });
      revalidateCategories();
      return row;
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateName();
      throw error;
    }
  });
}

export async function updateCategory(
  id: string,
  input: UpdateCategoryInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireAdmin();
    const categoryId = uuidSchema.parse(id);
    const data = updateCategorySchema.parse(input);
    const existing = await getCategoryInOrg(actor.organizationId, categoryId);
    if (!existing) throw new NotFoundError('Category not found');
    if (Object.keys(data).length === 0) return { id: categoryId };
    try {
      await db
        .update(activityCategories)
        .set(data)
        .where(and(eq(activityCategories.organizationId, actor.organizationId), eq(activityCategories.id, categoryId)));
    } catch (error) {
      if (isUniqueViolation(error)) throw duplicateName();
      throw error;
    }
    await db.insert(auditLogs).values({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'category.update',
      targetType: 'activity_category',
      targetId: categoryId,
      metadata: { before: { name: existing.name, color: existing.color, productivityType: existing.productivityType }, after: data },
    });
    revalidateCategories();
    return { id: categoryId };
  });
}

/**
 * Delete a custom category. Default (system-seeded) categories → 403.
 * Rules cascade; past activity samples become uncategorized (FK set null).
 */
export async function deleteCategory(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireAdmin();
    const categoryId = uuidSchema.parse(id);
    const existing = await getCategoryInOrg(actor.organizationId, categoryId);
    if (!existing) throw new NotFoundError('Category not found');
    if (existing.isDefault) throw new ForbiddenError('Default categories cannot be deleted');

    await db.transaction(async (tx) => {
      await tx
        .delete(activityCategories)
        .where(and(eq(activityCategories.organizationId, actor.organizationId), eq(activityCategories.id, categoryId)));
      await tx.insert(auditLogs).values({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'category.delete',
        targetType: 'activity_category',
        targetId: categoryId,
        metadata: { name: existing.name },
      });
    });
    revalidateCategories();
    return { id: categoryId };
  });
}

/** Rules only affect samples ingested afterwards (historical rows keep their category). */
export async function createCategoryRule(input: CategoryRuleInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireAdmin();
    const data = categoryRuleSchema.parse(input);
    const category = await getCategoryInOrg(actor.organizationId, data.categoryId);
    if (!category) throw new NotFoundError('Category not found');

    const [dupe] = await db
      .select({ id: categoryRules.id })
      .from(categoryRules)
      .where(
        and(
          eq(categoryRules.organizationId, actor.organizationId),
          eq(categoryRules.categoryId, data.categoryId),
          eq(categoryRules.matchType, data.matchType),
          eq(categoryRules.matchValue, data.matchValue),
        ),
      )
      .limit(1);
    if (dupe) throw new ConflictError('This rule already exists');

    const [row] = await db
      .insert(categoryRules)
      .values({ ...data, organizationId: actor.organizationId })
      .returning({ id: categoryRules.id });
    if (!row) throw new Error('Rule insert returned no row');
    revalidateCategories();
    return row;
  });
}

export async function deleteCategoryRule(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await requireAdmin();
    const ruleId = uuidSchema.parse(id);
    const [row] = await db
      .delete(categoryRules)
      .where(and(eq(categoryRules.organizationId, actor.organizationId), eq(categoryRules.id, ruleId)))
      .returning({ id: categoryRules.id });
    if (!row) throw new NotFoundError('Rule not found');
    revalidateCategories();
    return row;
  });
}
