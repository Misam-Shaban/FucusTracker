import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Desktop Agent API keys (modules/reports-computer-activities.md §5).
 * Plaintext is shown to the user once; the DB stores only
 * `key_hash = HMAC-SHA256(AGENT_API_KEY_SECRET, key)` and an 8-char prefix.
 * Not `server-only` so the seed script can mint a dev key.
 */

export const AGENT_KEY_PREFIX = 'ftak_';

function secret(): string {
  const s = process.env.AGENT_API_KEY_SECRET;
  if (!s || s.length < 16) throw new Error('AGENT_API_KEY_SECRET is not set (min 16 chars).');
  return s;
}

export function hashAgentKey(key: string): string {
  return createHmac('sha256', secret()).update(key, 'utf8').digest('hex');
}

/** New random key: `{ key, keyHash, keyPrefix }`. */
export function generateAgentKey(): { key: string; keyHash: string; keyPrefix: string } {
  const key = `${AGENT_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
  return { key, keyHash: hashAgentKey(key), keyPrefix: key.slice(0, 8) };
}

/** Constant-time hex comparison (defence in depth after the indexed lookup). */
export function hashesEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
