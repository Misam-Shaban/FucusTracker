import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentAuthRequest, AgentDevice, User } from '@/lib/db/schema';

/** In-memory stand-in for agent_auth_requests / agent_devices / users. */
const state = vi.hoisted(() => ({
  requests: [] as AgentAuthRequest[],
  devices: [] as AgentDevice[],
  users: [] as User[],
  insertFailures: 0,
}));

vi.mock('@/lib/auth', () => ({ getCurrentUser: vi.fn(), requireAuth: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/queries/agent-devices.queries', () => {
  const userOf = (d: AgentDevice) =>
    state.users.find((u) => u.id === d.userId && u.organizationId === d.organizationId);
  const activeDevice = (match: (d: AgentDevice) => boolean) => {
    const device = state.devices.find((d) => match(d) && !d.revokedAt);
    const user = device && userOf(device);
    return device && user ? { device: { ...device }, user } : undefined;
  };
  return {
    deleteStaleAuthRequests: async () => {},
    insertAuthRequest: async (row: Partial<AgentAuthRequest>) => {
      if (state.insertFailures > 0) {
        state.insertFailures--;
        throw Object.assign(new Error('duplicate'), { code: '23505' });
      }
      state.requests.push({
        id: `req-${state.requests.length + 1}`,
        status: 'pending',
        userId: null,
        organizationId: null,
        ...row,
      } as AgentAuthRequest);
    },
    // A copy, as from a real query: racing callers each see the old status.
    findAuthRequestByDeviceCode: async (c: string) => {
      const r = state.requests.find((x) => x.deviceCode === c);
      return r && { ...r };
    },
    findAuthRequestByUserCode: async (c: string) => state.requests.find((r) => r.userCode === c),
    markAuthRequestExpired: async (id: string) => {
      state.requests.find((r) => r.id === id)!.status = 'expired';
    },
    approveAuthRequest: async (actor: User, code: string, now: Date) => {
      const r = state.requests.find((x) => x.userCode === code && x.status === 'pending' && x.expiresAt > now);
      if (!r) return undefined;
      Object.assign(r, { status: 'approved', userId: actor.id, organizationId: actor.organizationId });
      return { deviceName: r.deviceName };
    },
    consumeAuthRequest: async (
      { id, ...device }: { id: string; userId: string; organizationId: string; deviceName: string },
      tokens: Partial<AgentDevice>,
    ) => {
      const r = state.requests.find((x) => x.id === id && x.status === 'approved');
      if (!r) return undefined;
      r.status = 'consumed';
      const deviceId = `dev-${state.devices.length + 1}`;
      state.devices.push({ id: deviceId, revokedAt: null, lastUsedAt: null, ...device, ...tokens } as AgentDevice);
      return { deviceId };
    },
    findUserInOrg: async (org: string, id: string) =>
      state.users.find((u) => u.id === id && u.organizationId === org),
    findDeviceByAccessHash: async (h: string, now: Date) =>
      activeDevice((d) => d.accessTokenHash === h && d.accessExpiresAt > now),
    findDeviceByRefreshHash: async (h: string, now: Date) =>
      activeDevice((d) => d.refreshTokenHash === h && d.refreshExpiresAt > now),
    rotateDeviceTokens: async (id: string, oldHash: string, tokens: Partial<AgentDevice>, now: Date) => {
      const d = state.devices.find((x) => x.id === id && x.refreshTokenHash === oldHash && !x.revokedAt);
      if (d) Object.assign(d, tokens, { lastUsedAt: now });
      return Boolean(d);
    },
    findDeviceInOrg: async (org: string, id: string) =>
      state.devices.find((d) => d.id === id && d.organizationId === org),
    revokeDevice: async (_actor: User, device: AgentDevice, now: Date) => {
      state.devices.find((d) => d.id === device.id)!.revokedAt ??= now;
    },
  };
});

import {
  approveDeviceAuth,
  getPendingDeviceAuth,
  pollDeviceAuth,
  refreshDeviceTokens,
  revokeAgentDevice,
  startDeviceAuth,
} from '@/lib/agent/device-auth';
import {
  authRequestStatus,
  generateDeviceCode,
  generateUserCode,
  hashDeviceToken,
  mintDeviceTokens,
  normalizeUserCode,
  verifyDeviceToken,
} from '@/lib/agent/device-tokens';

const NOW = new Date('2026-12-17T10:00:00Z');
const after = (ms: number) => new Date(NOW.getTime() + ms);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const makeUser = (id: string, over: Partial<User> = {}) =>
  ({ id, organizationId: 'org_1', email: `${id}@x.test`, fullName: 'Test User', role: 'employee', isActive: true, ...over }) as User;
const employee = makeUser('user_1');

beforeEach(() => {
  vi.stubEnv('AGENT_API_KEY_SECRET', 'test-secret-test-secret-test-secret');
  state.requests = [];
  state.devices = [];
  state.users = [employee];
  state.insertFailures = 0;
});

/** start → approve → poll. */
async function connect() {
  const { deviceCode, userCode } = await startDeviceAuth({ deviceName: 'Laptop', osInfo: 'Windows 11' }, NOW);
  await approveDeviceAuth(employee, userCode, NOW);
  const result = await pollDeviceAuth(deviceCode, NOW);
  if (result.status !== 'approved') throw new Error(`expected approved, got ${result.status}`);
  return { deviceCode, userCode, ...result };
}

describe('codes and tokens', () => {
  it('generates codes in the documented format', () => {
    expect(generateDeviceCode()).toMatch(/^[0-9a-f]{64}$/);
    for (let i = 0; i < 50; i++) expect(generateUserCode()).toMatch(/^[A-Z]{4}-\d{4}$/);
  });
  it('normalizes typed user codes', () => {
    expect(normalizeUserCode(' bcdf1234 ')).toBe('BCDF-1234');
    expect(normalizeUserCode('BCDF-1234')).toBe('BCDF-1234');
    expect(normalizeUserCode('BCDF-12345')).toBeNull();
    expect(normalizeUserCode('')).toBeNull();
  });
  it('hashes and verifies tokens, keyed by the secret', () => {
    const { tokens, columns } = mintDeviceTokens(NOW);
    expect(tokens.accessToken).not.toBe(tokens.refreshToken);
    expect(columns.accessTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyDeviceToken(tokens.accessToken, columns.accessTokenHash)).toBe(true);
    expect(verifyDeviceToken(tokens.refreshToken, columns.accessTokenHash)).toBe(false);
    vi.stubEnv('AGENT_API_KEY_SECRET', 'another-secret-another-secret');
    expect(verifyDeviceToken(tokens.accessToken, columns.accessTokenHash)).toBe(false);
  });
  it('expires access after 1 hour and refresh after 30 days', () => {
    const { columns } = mintDeviceTokens(NOW);
    expect(columns.accessExpiresAt).toEqual(after(60 * MINUTE));
    expect(columns.refreshExpiresAt).toEqual(after(30 * DAY));
  });
});

describe('authRequestStatus', () => {
  it.each([
    ['pending', 1, 'pending'],
    ['pending', 0, 'expired'],
    ['approved', 1, 'approved'],
    ['approved', -1, 'expired'],
    ['consumed', -1, 'consumed'],
    ['expired', -1, 'expired'],
  ] as const)('%s with %i ms left → %s', (status, left, expected) => {
    expect(authRequestStatus({ status, expiresAt: after(left) }, NOW)).toBe(expected);
  });
});

describe('device login', () => {
  it('goes pending → approved (tokens once) → consumed', async () => {
    const { deviceCode, userCode, expiresIn } = await startDeviceAuth({ deviceName: 'Laptop', osInfo: undefined }, NOW);
    expect(expiresIn).toBe(600);
    expect(await pollDeviceAuth(deviceCode, NOW)).toEqual({ status: 'pending' });

    expect(await approveDeviceAuth(employee, userCode.toLowerCase(), NOW)).toEqual({ deviceName: 'Laptop' });
    const result = await pollDeviceAuth(deviceCode, NOW);
    expect(result).toMatchObject({
      status: 'approved',
      deviceId: 'dev-1',
      orgId: 'org_1',
      user: { id: 'user_1', email: 'user_1@x.test', fullName: 'Test User' },
    });
    if (result.status !== 'approved') throw new Error('unreachable');
    // Only hashes are stored.
    expect(state.devices[0]).toMatchObject({
      accessTokenHash: hashDeviceToken(result.accessToken),
      refreshTokenHash: hashDeviceToken(result.refreshToken),
    });

    expect(await pollDeviceAuth(deviceCode, NOW)).toEqual({ status: 'consumed' });
    expect(state.devices).toHaveLength(1);
  });

  it('hands out tokens once when two polls race', async () => {
    const { deviceCode, userCode } = await startDeviceAuth({ deviceName: undefined, osInfo: undefined }, NOW);
    await approveDeviceAuth(employee, userCode, NOW);
    const results = await Promise.all([pollDeviceAuth(deviceCode, NOW), pollDeviceAuth(deviceCode, NOW)]);
    expect(results.map((r) => r.status).sort()).toEqual(['approved', 'consumed']);
    expect(state.devices).toHaveLength(1);
  });

  it.each(['pending', 'approved'])('expires a %s request after 10 minutes', async (from) => {
    const { deviceCode, userCode } = await startDeviceAuth({ deviceName: undefined, osInfo: undefined }, NOW);
    if (from === 'approved') await approveDeviceAuth(employee, userCode, NOW);
    expect(await pollDeviceAuth(deviceCode, after(10 * MINUTE))).toEqual({ status: 'expired' });
    expect(state.requests[0]?.status).toBe('expired');
    expect(state.devices).toEqual([]);
  });

  it('rejects unknown device codes', async () => {
    await expect(pollDeviceAuth('nope', NOW)).rejects.toMatchObject({ status: 404 });
  });

  it('rejects approving an unknown, expired or already used code', async () => {
    const { userCode } = await startDeviceAuth({ deviceName: undefined, osInfo: undefined }, NOW);
    await expect(approveDeviceAuth(employee, 'BCDF-0000x', NOW)).rejects.toMatchObject({ status: 404 });
    await expect(approveDeviceAuth(employee, userCode, after(11 * MINUTE))).rejects.toMatchObject({ status: 404 });
    expect(await getPendingDeviceAuth(userCode, NOW)).toMatchObject({ userCode });
    await approveDeviceAuth(employee, userCode, NOW);
    await expect(approveDeviceAuth(makeUser('user_2'), userCode, NOW)).rejects.toMatchObject({ status: 404 });
    expect(state.requests[0]?.userId).toBe('user_1');
    expect(await getPendingDeviceAuth(userCode, NOW)).toBeNull();
  });

  it('gives no tokens to a user deactivated after approving', async () => {
    const { deviceCode, userCode } = await startDeviceAuth({ deviceName: undefined, osInfo: undefined }, NOW);
    await approveDeviceAuth(employee, userCode, NOW);
    state.users = [makeUser('user_1', { isActive: false })];
    await expect(pollDeviceAuth(deviceCode, NOW)).rejects.toMatchObject({ status: 403 });
    expect(state.devices).toEqual([]);
  });

  it('retries when a code collides', async () => {
    state.insertFailures = 2;
    await startDeviceAuth({ deviceName: undefined, osInfo: undefined }, NOW);
    expect(state.requests).toHaveLength(1);
  });
});

describe('refresh rotation', () => {
  it('returns a new pair and invalidates the old one', async () => {
    const first = await connect();
    const later = after(59 * MINUTE);
    const second = await refreshDeviceTokens(first.refreshToken, later);
    expect(second.accessToken).not.toBe(first.accessToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(state.devices[0]).toMatchObject({
      accessTokenHash: hashDeviceToken(second.accessToken),
      refreshTokenHash: hashDeviceToken(second.refreshToken),
      accessExpiresAt: new Date(later.getTime() + 60 * MINUTE),
      lastUsedAt: later,
    });
    await expect(refreshDeviceTokens(first.refreshToken, later)).rejects.toMatchObject({ status: 401 });
    await expect(refreshDeviceTokens(second.refreshToken, later)).resolves.toBeDefined();
  });

  it('lets only one of two concurrent refreshes win', async () => {
    const { refreshToken } = await connect();
    const results = await Promise.allSettled([refreshDeviceTokens(refreshToken, NOW), refreshDeviceTokens(refreshToken, NOW)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('rejects unknown, access, expired and revoked tokens', async () => {
    const { accessToken, refreshToken, deviceId } = await connect();
    await expect(refreshDeviceTokens('ftrt_nope', NOW)).rejects.toMatchObject({ status: 401 });
    await expect(refreshDeviceTokens(accessToken, NOW)).rejects.toMatchObject({ status: 401 });
    await expect(refreshDeviceTokens(refreshToken, after(30 * DAY))).rejects.toMatchObject({ status: 401 });
    await revokeAgentDevice(employee, deviceId, NOW);
    await expect(refreshDeviceTokens(refreshToken, NOW)).rejects.toMatchObject({ status: 401 });
  });
});

describe('revokeAgentDevice', () => {
  it('allows the owner and org admins only', async () => {
    const { deviceId } = await connect();
    await expect(revokeAgentDevice(makeUser('user_2'), deviceId, NOW)).rejects.toMatchObject({ status: 403 });
    await expect(revokeAgentDevice(makeUser('user_3', { role: 'manager' }), deviceId, NOW)).rejects.toMatchObject({ status: 403 });
    await expect(
      revokeAgentDevice(makeUser('user_4', { role: 'admin', organizationId: 'org_2' }), deviceId, NOW),
    ).rejects.toMatchObject({ status: 404 });
    expect(state.devices[0]?.revokedAt).toBeNull();
    await revokeAgentDevice(makeUser('user_5', { role: 'admin' }), deviceId, NOW);
    expect(state.devices[0]?.revokedAt).toEqual(NOW);
  });
});
