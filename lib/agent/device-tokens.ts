import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

import type { AgentAuthRequest, AgentAuthStatus } from '@/lib/db/schema';

/**
 * Codes, tokens and state rules for browser-based device login. Pure (no DB).
 * Tokens are opaque; only `HMAC-SHA256(AGENT_API_KEY_SECRET, token)` is stored.
 */

export const AUTH_REQUEST_TTL_SECONDS = 10 * 60;
export const ACCESS_TOKEN_TTL_MS = 60 * 60_000;
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60_000;

/** Consonants only: no O/0 or I/1 mix-ups and no accidental words. */
const USER_CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';

/** 64-char hex secret, held by the agent while it polls. */
export const generateDeviceCode = () => randomBytes(32).toString('hex');

/** Short code the user sees, e.g. `BCDF-1234`. */
export function generateUserCode(): string {
  const letters = Array.from({ length: 4 }, () => USER_CODE_LETTERS[randomInt(USER_CODE_LETTERS.length)]).join('');
  return `${letters}-${String(randomInt(10_000)).padStart(4, '0')}`;
}

/** Accepts `bcdf1234`, ` BCDF-1234 ` etc. Null if it can't be a user code. */
export function normalizeUserCode(input: string): string | null {
  const match = /^([A-Z]{4})-?(\d{4})$/.exec(input.trim().toUpperCase());
  return match ? `${match[1]}-${match[2]}` : null;
}

export type DeviceTokens = { accessToken: string; refreshToken: string };
export type DeviceTokenColumns = {
  accessTokenHash: string;
  refreshTokenHash: string;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
};

function secret(): string {
  const s = process.env.AGENT_API_KEY_SECRET;
  if (!s || s.length < 16) throw new Error('AGENT_API_KEY_SECRET is not set (min 16 chars).');
  return s;
}

export function hashDeviceToken(token: string): string {
  return createHmac('sha256', secret()).update(token, 'utf8').digest('hex');
}

/** Constant-time hex comparison (defence in depth after the indexed lookup). */
export function hashesEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function verifyDeviceToken(token: string, storedHash: string): boolean {
  return hashesEqual(hashDeviceToken(token), storedHash);
}

/** New token pair: plaintext for the agent, `columns` for agent_devices. */
export function mintDeviceTokens(now: Date): { tokens: DeviceTokens; columns: DeviceTokenColumns } {
  const accessToken = `ftat_${randomBytes(32).toString('base64url')}`;
  const refreshToken = `ftrt_${randomBytes(32).toString('base64url')}`;
  return {
    tokens: { accessToken, refreshToken },
    columns: {
      accessTokenHash: hashDeviceToken(accessToken),
      refreshTokenHash: hashDeviceToken(refreshToken),
      accessExpiresAt: new Date(now.getTime() + ACCESS_TOKEN_TTL_MS),
      refreshExpiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
    },
  };
}

/** Effective status: a pending/approved request past its expiry counts as expired. */
export function authRequestStatus(
  request: Pick<AgentAuthRequest, 'status' | 'expiresAt'>,
  now: Date,
): AgentAuthStatus {
  if (request.status === 'consumed') return 'consumed';
  return request.expiresAt <= now ? 'expired' : request.status;
}
