import 'server-only';

import { and, eq } from 'drizzle-orm';

import { hashAgentKey, hashesEqual } from '@/lib/agent/keys';
import { db } from '@/lib/db';
import { agentApiKeys, users, type User } from '@/lib/db/schema';
import { ForbiddenError, UnauthenticatedError } from '@/lib/errors';

/**
 * Desktop Agent auth (Pattern C): `X-Agent-Key` header → HMAC hash → `agent_api_keys`.
 * Never uses a Clerk session; middleware.ts lets /api/agent/* through untouched.
 */
export type AgentContext = { keyId: string; user: User };

const MAX_KEY_LENGTH = 200;

export async function authenticateAgent(req: Request): Promise<AgentContext> {
  const raw = req.headers.get('x-agent-key')?.trim();
  if (!raw || raw.length > MAX_KEY_LENGTH) throw new UnauthenticatedError('Invalid API key');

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

  if (!row || !hashesEqual(row.key.keyHash, keyHash)) throw new UnauthenticatedError('Invalid API key');
  if (row.key.revokedAt) throw new UnauthenticatedError('Key revoked');
  if (!row.user.isActive) throw new ForbiddenError('User is deactivated');

  await db.update(agentApiKeys).set({ lastUsedAt: new Date() }).where(eq(agentApiKeys.id, row.key.id));
  return { keyId: row.key.id, user: row.user };
}
