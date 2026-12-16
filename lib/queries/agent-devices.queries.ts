import 'server-only';

import { and, desc, eq, gt, inArray, isNull, lt, type SQL } from 'drizzle-orm';

import type { DeviceTokenColumns } from '@/lib/agent/device-tokens';
import { db } from '@/lib/db';
import {
  agentAuthRequests,
  agentDevices,
  auditLogs,
  users,
  type AgentAuthRequest,
  type AgentDevice,
  type NewAgentAuthRequest,
  type User,
} from '@/lib/db/schema';
import type { Actor } from '@/lib/permissions';
import type { AgentDeviceItem } from '@/types/settings';

/**
 * Device login storage. State changes are single conditional UPDATEs, so of two
 * concurrent callers (poll, refresh, approve) only one can win.
 */

/** Finished login attempts are kept this long before start() clears them out. */
const AUTH_REQUEST_RETENTION_MS = 24 * 60 * 60_000;

/** A device belongs to its user only while that user is still in the device's org. */
const deviceOwner = and(eq(users.id, agentDevices.userId), eq(users.organizationId, agentDevices.organizationId));

// ─── Auth requests ──────────────────────────────────────────────────────────

export async function insertAuthRequest(row: NewAgentAuthRequest): Promise<void> {
  await db.insert(agentAuthRequests).values(row);
}

/** /start is public, so old rows are cleared here rather than left to pile up. */
export async function deleteStaleAuthRequests(now: Date): Promise<void> {
  await db
    .delete(agentAuthRequests)
    .where(lt(agentAuthRequests.expiresAt, new Date(now.getTime() - AUTH_REQUEST_RETENTION_MS)));
}

async function findAuthRequest(where: SQL): Promise<AgentAuthRequest | undefined> {
  const [row] = await db.select().from(agentAuthRequests).where(where).limit(1);
  return row;
}

export const findAuthRequestByDeviceCode = (deviceCode: string) =>
  findAuthRequest(eq(agentAuthRequests.deviceCode, deviceCode));

export const findAuthRequestByUserCode = (userCode: string) =>
  findAuthRequest(eq(agentAuthRequests.userCode, userCode));

export async function markAuthRequestExpired(id: string): Promise<void> {
  await db
    .update(agentAuthRequests)
    .set({ status: 'expired' })
    .where(and(eq(agentAuthRequests.id, id), inArray(agentAuthRequests.status, ['pending', 'approved'])));
}

/** pending → approved for `actor`. Undefined if the code isn't pending any more. */
export async function approveAuthRequest(
  actor: Actor,
  userCode: string,
  now: Date,
): Promise<{ deviceName: string | null } | undefined> {
  const [row] = await db
    .update(agentAuthRequests)
    .set({ status: 'approved', userId: actor.id, organizationId: actor.organizationId })
    .where(
      and(
        eq(agentAuthRequests.userCode, userCode),
        eq(agentAuthRequests.status, 'pending'),
        gt(agentAuthRequests.expiresAt, now),
      ),
    )
    .returning({ deviceName: agentAuthRequests.deviceName });
  return row;
}

/**
 * approved → consumed, creating the device in the same transaction so a failure
 * leaves the request approved and the agent can poll again. Undefined if another
 * poll got there first.
 */
export async function consumeAuthRequest(
  request: { id: string; organizationId: string; userId: string; deviceName: string; osInfo: string | null },
  tokens: DeviceTokenColumns,
  now: Date,
): Promise<{ deviceId: string } | undefined> {
  return db.transaction(async (tx) => {
    const [consumed] = await tx
      .update(agentAuthRequests)
      .set({ status: 'consumed' })
      .where(
        and(
          eq(agentAuthRequests.id, request.id),
          eq(agentAuthRequests.status, 'approved'),
          gt(agentAuthRequests.expiresAt, now),
        ),
      )
      .returning({ id: agentAuthRequests.id });
    if (!consumed) return undefined;

    const { organizationId, userId, deviceName, osInfo } = request;
    const [device] = await tx
      .insert(agentDevices)
      .values({ organizationId, userId, deviceName, osInfo, ...tokens })
      .returning({ id: agentDevices.id });
    if (!device) throw new Error('Device insert returned no row');
    await tx.insert(auditLogs).values({
      organizationId,
      actorId: userId,
      action: 'agent_device.connect',
      targetType: 'agent_device',
      targetId: device.id,
      metadata: { deviceName, osInfo },
    });
    return { deviceId: device.id };
  });
}

export async function findUserInOrg(organizationId: string, userId: string): Promise<User | undefined> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, organizationId)))
    .limit(1);
  return user;
}

// ─── Devices ────────────────────────────────────────────────────────────────

export type DeviceWithUser = { device: AgentDevice; user: User };

async function findActiveDevice(tokenMatches: SQL | undefined): Promise<DeviceWithUser | undefined> {
  const [row] = await db
    .select({ device: agentDevices, user: users })
    .from(agentDevices)
    .innerJoin(users, deviceOwner)
    .where(and(tokenMatches, isNull(agentDevices.revokedAt)))
    .limit(1);
  return row;
}

export const findDeviceByAccessHash = (hash: string, now: Date) =>
  findActiveDevice(and(eq(agentDevices.accessTokenHash, hash), gt(agentDevices.accessExpiresAt, now)));

export const findDeviceByRefreshHash = (hash: string, now: Date) =>
  findActiveDevice(and(eq(agentDevices.refreshTokenHash, hash), gt(agentDevices.refreshExpiresAt, now)));

export async function touchDevice(id: string, now: Date): Promise<void> {
  await db.update(agentDevices).set({ lastUsedAt: now }).where(eq(agentDevices.id, id));
}

/** Swap the token pair. False if `oldRefreshHash` was already rotated or the device revoked. */
export async function rotateDeviceTokens(
  id: string,
  oldRefreshHash: string,
  tokens: DeviceTokenColumns,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(agentDevices)
    .set({ ...tokens, lastUsedAt: now })
    .where(
      and(
        eq(agentDevices.id, id),
        eq(agentDevices.refreshTokenHash, oldRefreshHash),
        isNull(agentDevices.revokedAt),
      ),
    )
    .returning({ id: agentDevices.id });
  return rows.length > 0;
}

/** Own devices, or the whole org's for an admin. Includes revoked; never the token hashes. */
export async function listAgentDevices(actor: Actor, now: Date = new Date()): Promise<AgentDeviceItem[]> {
  const rows = await db
    .select({
      id: agentDevices.id,
      userId: agentDevices.userId,
      userEmail: users.email,
      userFullName: users.fullName,
      deviceName: agentDevices.deviceName,
      osInfo: agentDevices.osInfo,
      createdAt: agentDevices.createdAt,
      lastUsedAt: agentDevices.lastUsedAt,
      refreshExpiresAt: agentDevices.refreshExpiresAt,
      revokedAt: agentDevices.revokedAt,
    })
    .from(agentDevices)
    .innerJoin(users, eq(users.id, agentDevices.userId))
    .where(
      and(
        eq(agentDevices.organizationId, actor.organizationId),
        actor.role === 'admin' ? undefined : eq(agentDevices.userId, actor.id),
      ),
    )
    // Postgres sorts NULLs first on DESC, so active devices come before revoked ones.
    .orderBy(desc(agentDevices.revokedAt), desc(agentDevices.createdAt));
  return rows.map(({ userEmail, userFullName, refreshExpiresAt, ...d }) => ({
    ...d,
    userName: userFullName ?? userEmail,
    isOwn: d.userId === actor.id,
    status: d.revokedAt ? 'revoked' : refreshExpiresAt <= now ? 'expired' : 'active',
    createdAt: d.createdAt.toISOString(),
    lastUsedAt: d.lastUsedAt?.toISOString() ?? null,
    revokedAt: d.revokedAt?.toISOString() ?? null,
  }));
}

export async function findDeviceInOrg(
  organizationId: string,
  id: string,
): Promise<Pick<AgentDevice, 'id' | 'userId' | 'deviceName'> | undefined> {
  const [row] = await db
    .select({ id: agentDevices.id, userId: agentDevices.userId, deviceName: agentDevices.deviceName })
    .from(agentDevices)
    .where(and(eq(agentDevices.organizationId, organizationId), eq(agentDevices.id, id)))
    .limit(1);
  return row;
}

/** Revoke with an audit entry. A no-op if it's already revoked. */
export async function revokeDevice(
  actor: Actor,
  device: Pick<AgentDevice, 'id' | 'userId' | 'deviceName'>,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [revoked] = await tx
      .update(agentDevices)
      .set({ revokedAt: now })
      .where(
        and(
          eq(agentDevices.organizationId, actor.organizationId),
          eq(agentDevices.id, device.id),
          isNull(agentDevices.revokedAt),
        ),
      )
      .returning({ id: agentDevices.id });
    if (!revoked) return;
    await tx.insert(auditLogs).values({
      organizationId: actor.organizationId,
      actorId: actor.id,
      action: 'agent_device.revoke',
      targetType: 'agent_device',
      targetId: device.id,
      metadata: { deviceName: device.deviceName, userId: device.userId },
    });
  });
}
