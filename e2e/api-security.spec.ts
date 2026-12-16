import fs from 'node:fs';
import path from 'node:path';

import { expect, test } from '@playwright/test';

/**
 * Every API route must reject a caller with no credentials (401) before doing
 * any work. Routes are discovered from app/api/** on disk, so a newly added
 * route is covered automatically — no list to keep in sync.
 *
 * - Clerk routes: no session → middleware / getCurrentUser() → 401.
 * - /api/agent/{sync,config}: no Bearer token or X-Agent-Key → 401.
 * - /api/agent/auth/{start,poll}: excluded — public, they begin a device login.
 * - /api/webhooks/*: excluded — authenticated by Svix signature, not a session.
 */

const API_DIR = path.join(process.cwd(), 'app', 'api');
const EXCLUDED = [/^\/api\/webhooks\//, /^\/api\/agent\/auth\/(start|poll)$/];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** Stand-in values for dynamic segments; auth must fail before they are looked up. */
const PARAM_VALUES: Record<string, string> = {
  id: '00000000-0000-0000-0000-000000000000',
  weekStart: '2026-01-05',
};

function findRouteFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return findRouteFiles(full);
    return /^route\.(ts|js)$/.test(entry.name) ? [full] : [];
  });
}

function toUrlPath(file: string): string {
  const rel = path.relative(API_DIR, path.dirname(file)).split(path.sep).join('/');
  const urlPath = `/api/${rel}`.replace(/\[(\.\.\.)?([^\]]+)\]/g, (_, _spread, name: string) => {
    const value = PARAM_VALUES[name];
    if (!value) throw new Error(`No PARAM_VALUES entry for dynamic segment [${name}] in ${file}`);
    return value;
  });
  return urlPath;
}

function exportedMethods(file: string): string[] {
  const src = fs.readFileSync(file, 'utf8');
  return METHODS.filter((m) =>
    new RegExp(`export\\s+(async\\s+)?function\\s+${m}\\b|export\\s+const\\s+${m}\\b`).test(src),
  );
}

const endpoints = findRouteFiles(API_DIR)
  .map((file) => ({ file, urlPath: toUrlPath(file) }))
  .filter(({ urlPath }) => !EXCLUDED.some((re) => re.test(urlPath)))
  .flatMap(({ file, urlPath }) => exportedMethods(file).map((method) => ({ method, urlPath })))
  .sort((a, b) => a.urlPath.localeCompare(b.urlPath) || a.method.localeCompare(b.method));

test.describe('API security: unauthenticated requests → 401', () => {
  // Plain request context: no stored Clerk session, no cookies, no agent key.
  test.use({ storageState: { cookies: [], origins: [] } });

  test('route discovery found the API surface', () => {
    expect(endpoints.length).toBeGreaterThan(30);
    expect(endpoints).toContainEqual({ method: 'GET', urlPath: '/api/users' });
  });

  for (const { method, urlPath } of endpoints) {
    test(`${method} ${urlPath} → 401`, async ({ request }) => {
      const res = await request.fetch(urlPath, {
        method,
        data: method === 'GET' || method === 'DELETE' ? undefined : {},
        maxRedirects: 0,
      });
      expect(res.status(), `body: ${(await res.text()).slice(0, 200)}`).toBe(401);
      const body = (await res.json()) as { error?: unknown; data?: unknown };
      expect(body.data).toBeUndefined();
      expect(typeof body.error).toBe('string');
    });
  }
});
