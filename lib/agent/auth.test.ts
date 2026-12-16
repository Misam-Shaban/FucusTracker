import { beforeEach, describe, expect, it, vi } from 'vitest';

import { hashDeviceToken } from '@/lib/agent/device-tokens';
import { hashAgentKey } from '@/lib/agent/keys';

const mocks = vi.hoisted(() => ({
  findDeviceByAccessHash: vi.fn(),
  touchDevice: vi.fn(),
  legacyRows: [] as unknown[],
  legacyUpdates: [] as unknown[],
}));

vi.mock('@/lib/queries/agent-devices.queries', () => ({
  findDeviceByAccessHash: mocks.findDeviceByAccessHash,
  touchDevice: mocks.touchDevice,
}));
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => mocks.legacyRows }) }) }),
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: async () => {
          mocks.legacyUpdates.push(values);
        },
      }),
    }),
  },
}));

import { authenticateAgentRequest } from '@/lib/agent/auth';

const TOKEN = 'ftat_valid';
const KEY = 'ftak_valid';
const user = (id: string, isActive = true) => ({ id, organizationId: 'org_1', isActive });
const request = (headers: Record<string, string>) => new Request('https://ft.example/api/agent/config', { headers });
const legacyKey = (over: object = {}, owner = user('legacy_user')) => {
  mocks.legacyRows = [{ key: { id: 'key-1', keyHash: hashAgentKey(KEY), revokedAt: null, ...over }, user: owner }];
};
const device = (owner = user('device_user')) =>
  mocks.findDeviceByAccessHash.mockImplementation(async (hash: string) =>
    hash === hashDeviceToken(TOKEN) ? { device: { id: 'dev-1' }, user: owner } : undefined,
  );

beforeEach(() => {
  vi.stubEnv('AGENT_API_KEY_SECRET', 'test-secret-test-secret-test-secret');
  mocks.findDeviceByAccessHash.mockReset().mockResolvedValue(undefined);
  mocks.touchDevice.mockReset();
  mocks.legacyRows = [];
  mocks.legacyUpdates = [];
});

describe('authenticateAgentRequest', () => {
  it('accepts a device Bearer token and records its use', async () => {
    device();
    expect(await authenticateAgentRequest(request({ Authorization: `Bearer ${TOKEN}` }))).toMatchObject({
      userId: 'device_user',
      orgId: 'org_1',
      deviceId: 'dev-1',
    });
    expect(mocks.touchDevice).toHaveBeenCalledWith('dev-1', expect.any(Date));
  });

  it('accepts a legacy X-Agent-Key', async () => {
    legacyKey();
    expect(await authenticateAgentRequest(request({ 'X-Agent-Key': KEY }))).toMatchObject({
      userId: 'legacy_user',
      orgId: 'org_1',
      deviceId: null,
    });
    expect(mocks.findDeviceByAccessHash).not.toHaveBeenCalled();
    expect(mocks.legacyUpdates).toHaveLength(1);
  });

  it('prefers Bearer, and falls back to the key when the token is not valid', async () => {
    device();
    legacyKey();
    const withToken = (t: string) => authenticateAgentRequest(request({ Authorization: `Bearer ${t}`, 'X-Agent-Key': KEY }));
    expect((await withToken(TOKEN)).userId).toBe('device_user');
    expect(mocks.legacyUpdates).toEqual([]);
    expect((await withToken('ftat_expired')).userId).toBe('legacy_user');
  });

  it.each<[string, Record<string, string>]>([
    ['no credentials', {}],
    ['an unknown token', { Authorization: 'Bearer ftat_nope' }],
    ['a non-Bearer scheme', { Authorization: `Basic ${TOKEN}` }],
    ['an unknown key', { 'X-Agent-Key': 'ftak_nope' }],
    ['an oversized token', { Authorization: `Bearer ${'a'.repeat(201)}` }],
  ])('rejects %s with 401 Unauthorized', async (_name, headers) => {
    device();
    await expect(authenticateAgentRequest(request(headers))).rejects.toMatchObject({ status: 401, message: 'Unauthorized' });
  });

  it('keeps the "Key revoked" message for legacy keys', async () => {
    legacyKey({ revokedAt: new Date() });
    await expect(authenticateAgentRequest(request({ 'X-Agent-Key': KEY }))).rejects.toMatchObject({
      status: 401,
      message: 'Key revoked',
    });
  });

  it('refuses deactivated users with 403', async () => {
    device(user('device_user', false));
    await expect(authenticateAgentRequest(request({ Authorization: `Bearer ${TOKEN}` }))).rejects.toMatchObject({ status: 403 });
    legacyKey({}, user('legacy_user', false));
    await expect(authenticateAgentRequest(request({ 'X-Agent-Key': KEY }))).rejects.toMatchObject({ status: 403 });
    expect(mocks.touchDevice).not.toHaveBeenCalled();
    expect(mocks.legacyUpdates).toEqual([]);
  });
});
