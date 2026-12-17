import { closeDb, sql } from './support/db';
import { asRole, expect, test } from './support/fixtures';

/**
 * Desktop Agent API — AG-10 … AG-13, which need a real signed-in browser session.
 * AG-01 … AG-09 are curl tests in e2e/agent/agent-api.sh.
 */

const DEVICE = 'e2e-device';

async function deleteDevices() {
  await sql()`delete from agent_devices where device_name = ${DEVICE}`;
  await sql()`delete from agent_auth_requests where device_name = ${DEVICE}`;
}

test.afterAll(async () => {
  await deleteDevices();
  await closeDb();
});

test.describe('employee', () => {
  test.use(asRole('employee'));

  test('AG-10: agent endpoints ignore a Clerk session — no Bearer token → 401', async ({ page }) => {
    await page.goto('/'); // fresh Clerk session cookie on this context
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name.startsWith('__session'))).toBe(true);

    const sync = await page.request.post('/api/agent/sync', { data: { samples: [] } });
    expect(sync.status()).toBe(401);
    const config = await page.request.get('/api/agent/config');
    expect(config.status()).toBe(401);
  });

  test('AG-11: device login — approve in the browser, sync, refresh, revoke', async ({ page, request, e2e }) => {
    await deleteDevices();
    const start = await request.post('/api/agent/auth/start', { data: { deviceName: DEVICE, osInfo: 'Windows 11' } });
    expect(start.status()).toBe(200);
    const { deviceCode, userCode, verificationUrl, expiresIn } = await start.json();
    expect(expiresIn).toBe(600);
    expect(verificationUrl).toContain(`/desktop-login?code=${userCode}`);
    const poll = () => request.get(`/api/agent/auth/poll?deviceCode=${deviceCode}`);
    expect(await (await poll()).json()).toEqual({ status: 'pending' });

    await page.goto(`/desktop-login?code=${userCode}`);
    await expect(page.getByText(userCode, { exact: true })).toBeVisible();
    await expect(page.getByText(DEVICE)).toBeVisible();
    await page.getByRole('button', { name: 'Approve & Connect' }).click();
    await expect(page.getByText('Device connected!')).toBeVisible();

    const approved = await (await poll()).json();
    expect(approved).toMatchObject({ status: 'approved', orgId: e2e.orgId, user: { id: e2e.users.employee.id } });
    expect((await poll()).status()).toBe(410); // tokens are handed out once
    await page.reload();
    await expect(page.getByText("This code can't be used")).toBeVisible();

    const config = (token: string) =>
      request.get('/api/agent/config', { headers: { Authorization: `Bearer ${token}` } });
    const refresh = (refreshToken: string) => request.post('/api/agent/auth/refresh', { data: { refreshToken } });
    expect((await config(approved.accessToken)).status()).toBe(200);

    const refreshed = await refresh(approved.refreshToken);
    expect(refreshed.status()).toBe(200);
    const tokens = await refreshed.json();
    expect((await config(approved.accessToken)).status()).toBe(401);
    expect((await refresh(approved.refreshToken)).status()).toBe(401);
    const sync = await request.post('/api/agent/sync', {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
      data: { samples: [] },
    });
    expect(sync.status()).toBe(200);

    await page.goto('/settings/desktop-agent');
    const row = page.getByRole('row').filter({ hasText: DEVICE });
    await expect(row).toContainText('Windows 11');
    await row.getByRole('button', { name: 'Revoke' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke' }).click();
    await expect(row.getByText('Revoked')).toBeVisible();
    expect((await config(tokens.accessToken)).status()).toBe(401);
    expect((await refresh(tokens.refreshToken)).status()).toBe(401);
  });

  test('AG-12: only the owner or an admin sees and revokes a device', async ({ page, pageAs, request }) => {
    await deleteDevices();
    const start = await request.post('/api/agent/auth/start', { data: { deviceName: DEVICE } });
    const { deviceCode, userCode } = await start.json();
    await page.goto('/');
    expect((await page.request.post('/api/agent/auth/approve', { data: { userCode } })).status()).toBe(200);
    const { deviceId } = await (await request.get(`/api/agent/auth/poll?deviceCode=${deviceCode}`)).json();

    const ids = async (p: typeof page) =>
      (await (await p.request.get('/api/agent/devices')).json()).data.map((d: { id: string }) => d.id);
    const manager = await pageAs('manager');
    await manager.goto('/');
    expect(await ids(manager)).not.toContain(deviceId);
    expect((await manager.request.delete(`/api/agent/devices/${deviceId}`)).status()).toBe(403);

    const admin = await pageAs('admin');
    await admin.goto('/');
    expect(await ids(admin)).toContain(deviceId);
    expect((await admin.request.delete(`/api/agent/devices/${deviceId}`)).status()).toBe(200);
  });
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('AG-13: /desktop-login sends you to sign-in and keeps the code', async ({ page }) => {
    await page.goto('/desktop-login?code=BCDF-1234');
    await expect(page).toHaveURL(/\/sign-in/);
    expect(decodeURIComponent(page.url())).toContain('/desktop-login?code=BCDF-1234');
  });
});
