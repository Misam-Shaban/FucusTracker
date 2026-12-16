import { relations, sql } from 'drizzle-orm';
import { check, index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';

import { createdAt, inList, organizationIdColumn, tstz, uuidPk } from './columns';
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

// ─── agent_auth_requests (browser pairing, one row per login attempt) ───────
export const AGENT_AUTH_STATUSES = ['pending', 'approved', 'consumed', 'expired'] as const;
export type AgentAuthStatus = (typeof AGENT_AUTH_STATUSES)[number];

export const agentAuthRequests = pgTable(
  'agent_auth_requests',
  {
    id: uuidPk(),
    // Both null until a signed-in user approves the request.
    organizationId: text('organization_id').references(() => organizations.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id),
    deviceCode: text('device_code').notNull(), // secret, held by the agent only
    userCode: text('user_code').notNull(), // shown to the user, e.g. ABCD-1234
    status: text('status', { enum: AGENT_AUTH_STATUSES }).notNull().default('pending'),
    deviceName: text('device_name'),
    osInfo: text('os_info'),
    expiresAt: tstz('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('agent_auth_requests_device_code_unique').on(t.deviceCode),
    uniqueIndex('agent_auth_requests_user_code_unique').on(t.userCode),
    index('agent_auth_requests_expires_idx').on(t.expiresAt),
    check('agent_auth_requests_status_check', sql`${t.status} IN (${inList(AGENT_AUTH_STATUSES)})`),
  ],
);

// ─── agent_devices (paired devices + their current token pair) ──────────────
export const agentDevices = pgTable(
  'agent_devices',
  {
    id: uuidPk(),
    organizationId: organizationIdColumn().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    deviceName: text('device_name').notNull(),
    osInfo: text('os_info'),
    accessTokenHash: text('access_token_hash').notNull(), // HMAC-SHA256, like agent_api_keys.key_hash
    refreshTokenHash: text('refresh_token_hash').notNull(),
    accessExpiresAt: tstz('access_expires_at').notNull(),
    refreshExpiresAt: tstz('refresh_expires_at').notNull(),
    lastUsedAt: tstz('last_used_at'),
    revokedAt: tstz('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('agent_devices_org_user_idx').on(t.organizationId, t.userId),
    uniqueIndex('agent_devices_access_token_hash_unique').on(t.accessTokenHash),
    uniqueIndex('agent_devices_refresh_token_hash_unique').on(t.refreshTokenHash),
  ],
);

export const agentDevicesRelations = relations(agentDevices, ({ one }) => ({
  user: one(users, { fields: [agentDevices.userId], references: [users.id] }),
}));

export type AgentAuthRequest = typeof agentAuthRequests.$inferSelect;
export type NewAgentAuthRequest = typeof agentAuthRequests.$inferInsert;
export type AgentDevice = typeof agentDevices.$inferSelect;
export type NewAgentDevice = typeof agentDevices.$inferInsert;
