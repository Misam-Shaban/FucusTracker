import 'server-only';

import { and, eq } from 'drizzle-orm';

import { hashDeviceToken } from '@/lib/agent/device-tokens';
import { hashAgentKey, hashesEqual } from '@/lib/agent/keys';
import { db } from '@/lib/db';
import { agentApiKeys, users, type User } from '@/lib/db/schema';
import { ForbiddenError, UnauthenticatedError } from '@/lib/errors';
import { findDeviceByAccessHash, touchDevice } from '@/lib/queries/agent-devices.queries';

/**
 * Desktop Agent auth (Pattern C). Never uses a Clerk session; middleware.ts lets
 * /api/agent/* through untouched.
 * 1. `Authorization: Bearer <access token>` → `agent_devices` (device login)
 * 2. `X-Agent-Key` → `agent_api_keys` (legacy)
 */
export type AgentContext = {
  userId: string;
  orgId: string;
  /** Null for legacy API keys. */
  deviceId: string | null;
  user: User;
};

const MAX_CREDENTIAL_LENGTH = 200;

function context(user: User, deviceId: string | null): AgentContext {
  if (!user.isActive) throw new ForbiddenError('User is deactivated');
  return { userId: user.id, orgId: user.organizationId, deviceId, user };
}

async function authenticateBearer(req: Request): Promise<AgentContext | null> {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')?.trim() ?? '')?.[1];
  if (!token || token.length > MAX_CREDENTIAL_LENGTH) return null;
  const now = new Date();
  const found = await findDeviceByAccessHash(hashDeviceToken(token), now);
  if (!found) return null;
  const ctx = context(found.user, found.device.id);
  await touchDevice(found.device.id, now);
  return ctx;
}

async function authenticateLegacyKey(req: Request): Promise<AgentContext | null> {
  const raw = req.headers.get('x-agent-key')?.trim();
  if (!raw || raw.length > MAX_CREDENTIAL_LENGTH) return null;

  const keyHash = hashAgentKey(raw);
  const [row] = await db
    .select({ key: agentApiKeys, user: users })
    .from(agentApiKeys)
    .innerJoin(
      users,
      and(eq(users.id, agentApiKeys.userId), eq(users.organizationId, agentApiKeys.organizationId)),
    )
    .where(eq(agentApiKeys.keyHash, keyHash))
    .limit(1);

  if (!row || !hashesEqual(row.key.keyHash, keyHash)) return null;
  // Existing agents and tests rely on this message (AG-08).
  if (row.key.revokedAt) throw new UnauthenticatedError('Key revoked');
  const ctx = context(row.user, null);
  await db.update(agentApiKeys).set({ lastUsedAt: new Date() }).where(eq(agentApiKeys.id, row.key.id));
  return ctx;
}

export async function authenticateAgentRequest(req: Request): Promise<AgentContext> {
  const ctx = (await authenticateBearer(req)) ?? (await authenticateLegacyKey(req));
  if (!ctx) throw new UnauthenticatedError('Unauthorized');
  return ctx;
}
