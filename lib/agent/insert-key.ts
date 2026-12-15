import 'server-only';

import { eq } from 'drizzle-orm';

import type { generateAgentKey } from '@/lib/agent/keys';
import { db } from '@/lib/db';
import { agentApiKeys, auditLogs, users, type AgentApiKey } from '@/lib/db/schema';
import { BadRequestError } from '@/lib/errors';
import { createNotification } from '@/lib/notifications';
import type { Actor } from '@/lib/permissions';
import { countActiveAgentKeys } from '@/lib/queries/settings.queries';
import { MAX_ACTIVE_AGENT_KEYS } from '@/lib/validations/settings';

export class AgentKeyLimitError extends BadRequestError {
  constructor() {
    super(`Max ${MAX_ACTIVE_AGENT_KEYS} keys. Revoke one before generating another.`);
    this.name = 'AgentKeyLimitError';
  }
}

/** Store a minted key for `actor` with its audit log and notification. Enforces the active-key cap. */
export async function insertAgentKey(
  actor: Actor,
  minted: ReturnType<typeof generateAgentKey>,
  deviceName: string | null,
): Promise<AgentApiKey> {
  return db.transaction(async (tx) => {
    // Serialize concurrent generations for this user so the cap can't be raced past.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, actor.id)).for('update');
    if ((await countActiveAgentKeys(actor.organizationId, actor.id, tx)) >= MAX_ACTIVE_AGENT_KEYS) {
      throw new AgentKeyLimitError();
    }
    const [created] = await tx
      .insert(agentApiKeys)
      .values({
        organizationId: actor.organizationId,
        userId: actor.id,
        keyHash: minted.keyHash,
        keyPrefix: minted.keyPrefix,
        deviceName,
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
}
