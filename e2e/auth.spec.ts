import { asRole, closeDb, expect, test } from './support/fixtures';

/** Auth & RBAC — test-cases.csv AU-01 … AU-07. */

test.afterAll(closeDb);

const nav = (page: import('@playwright/test').Page) => page.getByRole('navigation', { name: 'Main' });

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('AU-01: opening / without a session redirects to Clerk sign-in', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/sign-in/);
    await expect(page.getByRole('textbox', { name: /email/i })).toBeVisible();
  });

  test('AU-01: protected pages also redirect to sign-in', async ({ page }) => {
    for (const path of ['/track/timesheet', '/team/timesheet-approvals', '/settings/org']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/sign-in/);
    }
  });

  test('AU-02: email + password sign-in lands on the role dashboard', async ({ page, e2e }) => {
    await page.goto('/sign-in');
    await page.getByRole('textbox', { name: /email/i }).fill(e2e.users.employee.email);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByLabel('Password', { exact: true }).fill(e2e.password);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();

    // Clerk may ask for an email code on a new device; +clerk_test emails accept 424242.
    const codeInput = page.getByRole('textbox', { name: /code/i }).first();
    const landed = nav(page).or(page.getByRole('heading', { name: 'Choose an organization' }));
    await expect(landed.or(codeInput).first()).toBeVisible({ timeout: 30_000 });
    if (await codeInput.isVisible()) await codeInput.pressSequentially('424242');

    // Either straight to the dashboard (org already active) or via org selection.
    await expect(landed.first()).toBeVisible({ timeout: 30_000 });
    if (await page.getByRole('heading', { name: 'Choose an organization' }).isVisible()) {
      await page.getByRole('button', { name: /^Syyniq|Join|Open/ }).first().click();
    }
    await expect(nav(page)).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL((url) => url.pathname === '/');
    // Employee dashboard (DB-01 layout marker: greeting).
    await expect(page.getByText(/Good (morning|afternoon|evening)/)).toBeVisible();
  });

  test('AU-07: API routes return 401 without a session', async ({ request }) => {
    for (const path of [
      '/api/time-entries?weekStart=2026-11-30',
      '/api/timesheets/2026-11-30',
      '/api/timer/active',
      '/api/notifications',
      '/api/users',
      '/api/projects',
      '/api/settings/org',
      '/api/team/timesheet-approvals',
    ]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(401);
    }
  });
});

test.describe('employee', () => {
  test.use(asRole('employee'));

  test('AU-03: sidebar hides Team and Org Settings', async ({ page }) => {
    await page.goto('/');
    const sidebar = nav(page);
    await expect(sidebar.getByRole('link', { name: 'TimeSheet', exact: true })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Profile' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'TimeSheet Approvals' })).toHaveCount(0);
    await expect(sidebar.getByRole('link', { name: 'Users' })).toHaveCount(0);
    await expect(sidebar.getByRole('link', { name: 'Organization' })).toHaveCount(0);
  });

  test('AU-06: typing forbidden URLs redirects to /403', async ({ page }) => {
    for (const path of ['/team/timesheet-approvals', '/settings/org']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/403$/);
      await expect(page.getByRole('heading', { name: /don.t have access/i })).toBeVisible();
    }
  });
});

test.describe('manager', () => {
  test.use(asRole('manager'));

  test('AU-04: sidebar shows Team Users + Approvals, hides Org Settings', async ({ page }) => {
    await page.goto('/');
    const sidebar = nav(page);
    await expect(sidebar.getByRole('link', { name: 'Users' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'TimeSheet Approvals' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Organization' })).toHaveCount(0);
  });
});

test.describe('admin', () => {
  test.use(asRole('admin'));

  test('AU-05: sidebar shows every module including Settings → Organization', async ({ page }) => {
    await page.goto('/');
    const sidebar = nav(page);
    for (const name of [
      'Dashboard',
      'TimeSheet',
      'Projects',
      'Time',
      'Computer Activities',
      'Calendar',
      'Time Clock',
      'Away Time',
      'Users',
      'TimeSheet Approvals',
      'Organization',
      'Profile',
      'Desktop Agent',
    ]) {
      await expect(sidebar.getByRole('link', { name, exact: true }), name).toBeVisible();
    }
  });
});
