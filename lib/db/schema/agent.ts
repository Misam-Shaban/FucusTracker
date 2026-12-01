import { relations } from 'drizzle-orm';
import { index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';

import { createdAt, organizationIdColumn, tstz, uuidPk } from './columns';
import { organizations, users } from './users';

// ─── agent_api_keys (Desktop Agent auth) ────────────────────────────────────
export const agentApiKeys = pgTable(
  'agent_api_keys',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    keyHash: text('key_hash').notNull(), // SHA-256 of raw key
    keyPrefix: text('key_prefix').notNull(), // first 8 chars, for display
    deviceName: text('device_name'),
    lastUsedAt: tstz('last_used_at'),
    revokedAt: tstz('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('agent_api_keys_user_idx').on(t.userId),
    uniqueIndex('agent_api_keys_key_hash_unique').on(t.keyHash),
  ],
);

export const agentApiKeysRelations = relations(agentApiKeys, ({ one }) => ({
  user: one(users, { fields: [agentApiKeys.userId], references: [users.id] }),
}));

export type AgentApiKey = typeof agentApiKeys.$inferSelect;
export type NewAgentApiKey = typeof agentApiKeys.$inferInsert;
