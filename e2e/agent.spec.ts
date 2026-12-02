import { asRole, expect, test } from './support/fixtures';

/**
 * Desktop Agent API — AG-10. The rest of AG-01 … AG-09 are curl tests in
 * e2e/agent/agent-api.sh; this one needs a real signed-in browser session.
 */

test.describe('employee', () => {
  test.use(asRole('employee'));

  test('AG-10: agent endpoints ignore a Clerk session — no X-Agent-Key → 401', async ({ page }) => {
    await page.goto('/'); // fresh Clerk session cookie on this context
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name.startsWith('__session'))).toBe(true);

    const sync = await page.request.post('/api/agent/sync', { data: { samples: [] } });
    expect(sync.status()).toBe(401);
    const config = await page.request.get('/api/agent/config');
    expect(config.status()).toBe(401);
  });
});
