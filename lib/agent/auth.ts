import 'server-only';

import type { User } from '@/lib/db/schema';
import { hashDeviceToken } from '@/lib/agent/device-tokens';
import { ForbiddenError, UnauthenticatedError } from '@/lib/errors';
import { findDeviceByAccessHash, touchDevice } from '@/lib/queries/agent-devices.queries';

/**
 * Desktop Agent auth (Pattern C). Never uses a Clerk session; middleware.ts lets
 * /api/agent/* through untouched. The only accepted credential is
 * `Authorization: Bearer <access token>` issued by browser device login and
 * checked against `agent_devices`.
 */
export type AgentContext = {
  userId: string;
  orgId: string;
  deviceId: string;
  user: User;
};

const MAX_CREDENTIAL_LENGTH = 200;

export async function authenticateAgentRequest(req: Request): Promise<AgentContext> {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')?.trim() ?? '')?.[1];
  if (!token || token.length > MAX_CREDENTIAL_LENGTH) throw new UnauthenticatedError('Unauthorized');
  const now = new Date();
  const found = await findDeviceByAccessHash(hashDeviceToken(token), now);
  if (!found) throw new UnauthenticatedError('Unauthorized');
  if (!found.user.isActive) throw new ForbiddenError('User is deactivated');
  await touchDevice(found.device.id, now);
  return { userId: found.user.id, orgId: found.user.organizationId, deviceId: found.device.id, user: found.user };
}
