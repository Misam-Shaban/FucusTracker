import { beforeEach, describe, expect, it, vi } from 'vitest';

import { hashDeviceToken } from '@/lib/agent/device-tokens';

const mocks = vi.hoisted(() => ({
  findDeviceByAccessHash: vi.fn(),
  touchDevice: vi.fn(),
}));

vi.mock('@/lib/queries/agent-devices.queries', () => ({
  findDeviceByAccessHash: mocks.findDeviceByAccessHash,
  touchDevice: mocks.touchDevice,
}));

import { authenticateAgentRequest } from '@/lib/agent/auth';

const TOKEN = 'ftat_valid';
const user = (id: string, isActive = true) => ({ id, organizationId: 'org_1', isActive });
const request = (headers: Record<string, string>) => new Request('https://ft.example/api/agent/config', { headers });
const device = (owner = user('device_user')) =>
  mocks.findDeviceByAccessHash.mockImplementation(async (hash: string) =>
    hash === hashDeviceToken(TOKEN) ? { device: { id: 'dev-1' }, user: owner } : undefined,
  );

beforeEach(() => {
  vi.stubEnv('AGENT_API_KEY_SECRET', 'test-secret-test-secret-test-secret');
  mocks.findDeviceByAccessHash.mockReset().mockResolvedValue(undefined);
  mocks.touchDevice.mockReset();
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

  it.each<[string, Record<string, string>]>([
    ['no credentials', {}],
    ['an unknown, expired or revoked token', { Authorization: 'Bearer ftat_nope' }],
    ['a non-Bearer scheme', { Authorization: `Basic ${TOKEN}` }],
    ['an oversized token', { Authorization: `Bearer ${'a'.repeat(201)}` }],
    ['a legacy X-Agent-Key header', { 'X-Agent-Key': 'ftak_legacy' }],
  ])('rejects %s with 401 Unauthorized', async (_name, headers) => {
    device();
    await expect(authenticateAgentRequest(request(headers))).rejects.toMatchObject({ status: 401, message: 'Unauthorized' });
    expect(mocks.touchDevice).not.toHaveBeenCalled();
  });

  it('refuses deactivated users with 403', async () => {
    device(user('device_user', false));
    await expect(authenticateAgentRequest(request({ Authorization: `Bearer ${TOKEN}` }))).rejects.toMatchObject({ status: 403 });
    expect(mocks.touchDevice).not.toHaveBeenCalled();
  });
});
