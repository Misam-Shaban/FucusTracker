import 'server-only';

import {
  AUTH_REQUEST_TTL_SECONDS,
  authRequestStatus,
  generateDeviceCode,
  generateUserCode,
  hashDeviceToken,
  mintDeviceTokens,
  normalizeUserCode,
  type DeviceTokens,
} from '@/lib/agent/device-tokens';
import { ForbiddenError, isUniqueViolation, NotFoundError, UnauthenticatedError } from '@/lib/errors';
import { hasRole, type Actor } from '@/lib/permissions';
import * as store from '@/lib/queries/agent-devices.queries';
import type { StartDeviceAuthInput } from '@/lib/validations/agent-auth';

/**
 * Browser-based device login for the Desktop Agent:
 * start (agent) → approve (signed-in browser) → poll (agent gets tokens) → refresh.
 */

const MAX_CODE_ATTEMPTS = 5;
const UNNAMED_DEVICE = 'Unnamed device';

export async function startDeviceAuth(
  input: StartDeviceAuthInput,
  now: Date = new Date(),
): Promise<{ deviceCode: string; userCode: string; expiresIn: number }> {
  await store.deleteStaleAuthRequests(now);
  for (let attempt = 1; ; attempt++) {
    const deviceCode = generateDeviceCode();
    const userCode = generateUserCode();
    try {
      await store.insertAuthRequest({
        deviceCode,
        userCode,
        deviceName: input.deviceName ?? null,
        osInfo: input.osInfo ?? null,
        expiresAt: new Date(now.getTime() + AUTH_REQUEST_TTL_SECONDS * 1000),
      });
      return { deviceCode, userCode, expiresIn: AUTH_REQUEST_TTL_SECONDS };
    } catch (error) {
      // The short user code can collide with a recent one; try another.
      if (!isUniqueViolation(error) || attempt >= MAX_CODE_ATTEMPTS) throw error;
    }
  }
}

export type PollResult =
  | { status: 'pending' | 'expired' | 'consumed' }
  | ({
      status: 'approved';
      deviceId: string;
      user: { id: string; email: string; fullName: string | null };
      orgId: string;
    } & DeviceTokens);

/** One poll by the agent. Tokens are handed out exactly once, on the first poll after approval. */
export async function pollDeviceAuth(deviceCode: string, now: Date = new Date()): Promise<PollResult> {
  const request = await store.findAuthRequestByDeviceCode(deviceCode);
  if (!request) throw new NotFoundError('Unknown device code');

  const status = authRequestStatus(request, now);
  if (status === 'expired' && request.status !== 'expired') await store.markAuthRequestExpired(request.id);
  if (status !== 'approved') return { status };

  const { id, organizationId, userId, osInfo } = request;
  if (!organizationId || !userId) throw new Error(`Approved auth request ${id} has no user`);
  const user = await store.findUserInOrg(organizationId, userId);
  if (!user?.isActive) throw new ForbiddenError('User is deactivated');

  const { tokens, columns } = mintDeviceTokens(now);
  const deviceName = request.deviceName ?? UNNAMED_DEVICE;
  const device = await store.consumeAuthRequest({ id, organizationId, userId, deviceName, osInfo }, columns, now);
  if (!device) return { status: 'consumed' };
  return {
    status: 'approved',
    ...tokens,
    deviceId: device.deviceId,
    user: { id: user.id, email: user.email, fullName: user.fullName },
    orgId: organizationId,
  };
}

/** Exchange a refresh token for a new pair. The old pair stops working immediately. */
export async function refreshDeviceTokens(refreshToken: string, now: Date = new Date()): Promise<DeviceTokens> {
  const oldHash = hashDeviceToken(refreshToken);
  const found = await store.findDeviceByRefreshHash(oldHash, now);
  if (!found) throw new UnauthenticatedError('Unauthorized');
  if (!found.user.isActive) throw new ForbiddenError('User is deactivated');

  const { tokens, columns } = mintDeviceTokens(now);
  if (!(await store.rotateDeviceTokens(found.device.id, oldHash, columns, now))) {
    throw new UnauthenticatedError('Unauthorized');
  }
  return tokens;
}

/** Approve a pending request as `actor`, whose account the device will then use. */
export async function approveDeviceAuth(
  actor: Actor,
  userCode: string,
  now: Date = new Date(),
): Promise<{ deviceName: string | null }> {
  const code = normalizeUserCode(userCode);
  const approved = code ? await store.approveAuthRequest(actor, code, now) : undefined;
  if (!approved) throw new NotFoundError('This code is invalid, expired or already used.');
  return approved;
}

/** What /desktop-login shows for a code; null unless it can be approved right now. */
export async function getPendingDeviceAuth(
  userCode: string,
  now: Date = new Date(),
): Promise<{ userCode: string; deviceName: string | null; osInfo: string | null } | null> {
  const code = normalizeUserCode(userCode);
  const request = code ? await store.findAuthRequestByUserCode(code) : undefined;
  if (!request || authRequestStatus(request, now) !== 'pending') return null;
  return { userCode: request.userCode, deviceName: request.deviceName, osInfo: request.osInfo };
}

/** Owner or org admin only. Idempotent. */
export async function revokeAgentDevice(actor: Actor, id: string, now: Date = new Date()): Promise<void> {
  const device = await store.findDeviceInOrg(actor.organizationId, id);
  if (!device) throw new NotFoundError('Device not found');
  if (device.userId !== actor.id && !hasRole(actor, ['admin'])) throw new ForbiddenError();
  await store.revokeDevice(actor, device, now);
}
