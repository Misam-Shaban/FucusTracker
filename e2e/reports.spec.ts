import type { Locator, Page } from '@playwright/test';

import {
  deleteActivityData,
  getCategoryByType,
  getTimesheet,
  insertActivitySamples,
  insertEntry,
} from './support/db';
import type { E2EState } from './support/env';
import { asRole, closeDb, currentWeekStart, expect, resetE2EData, test, todayKey } from './support/fixtures';

/**
 * Reports — test-cases.csv RT-01 … RT-05 (Time) and CA-01 … CA-05 (Computer Activities).
 *
 * Seeded data (all inside the default "This week" range):
 *  - time entries today: employee 2h, manager 3h, admin 1h on "E2E Project";
 *  - activity samples ending ≤ ~1h ago: employee 30 min "E2E Code" (productive)
 *    + 10 min "E2E Browser" on e2e-docs.example.com (neutral) + 5 idle minutes;
 *    manager 20 min "E2E Manager App"; admin 15 min "E2E Admin App".
 * Reports read the whole org for admins, so admin assertions only look for the
 * e2e rows, never for exact org totals.
 */

const EMPLOYEE = 'E2E Employee';
const MANAGER = 'E2E Manager';
const ADMIN = 'E2E Admin';
const DOMAIN = 'e2e-docs.example.com';

test.afterAll(closeDb);
test.beforeEach(async ({ e2e }) => {
  await resetE2EData(e2e);
  await deleteActivityData(Object.values(e2e.users).map((u) => u.id));
});
test.afterEach(async ({ e2e }) => {
  await deleteActivityData(Object.values(e2e.users).map((u) => u.id));
});

// ─── helpers ────────────────────────────────────────────────────────────────

async function seedTime(e2e: E2EState) {
  const today = todayKey();
  const week = currentWeekStart();
  const hours: Record<'employee' | 'manager' | 'admin', number> = { employee: 2, manager: 3, admin: 1 };
  for (const [who, h] of Object.entries(hours) as ['employee' | 'manager' | 'admin', number][]) {
    await insertEntry({
      orgId: e2e.orgId,
      userId: e2e.users[who].id,
      projectId: e2e.projects.active,
      entryDate: today,
      weekStart: week,
      durationSeconds: h * 3600,
    });
  }
}

async function seedActivities(e2e: E2EState) {
  const productive = await getCategoryByType(e2e.orgId, 'productive');
  const neutral = await getCategoryByType(e2e.orgId, 'neutral');
  const base = { orgId: e2e.orgId };
  await insertActivitySamples({
    ...base,
    userId: e2e.users.employee.id,
    app: 'E2E Code',
    minutes: 30,
    categoryId: productive.id,
    endMinutesAgo: 5,
  });
  await insertActivitySamples({
    ...base,
    userId: e2e.users.employee.id,
    app: 'E2E Browser',
    domain: DOMAIN,
    minutes: 10,
    categoryId: neutral.id,
    endMinutesAgo: 40,
  });
  await insertActivitySamples({
    ...base,
    userId: e2e.users.employee.id,
    app: 'E2E Code',
    minutes: 5,
    idle: true,
    categoryId: productive.id,
    endMinutesAgo: 55,
  });
  await insertActivitySamples({ ...base, userId: e2e.users.manager.id, app: 'E2E Manager App', minutes: 20, endMinutesAgo: 5 });
  await insertActivitySamples({ ...base, userId: e2e.users.admin.id, app: 'E2E Admin App', minutes: 15, endMinutesAgo: 5 });
  return { productive, neutral };
}

const summaryRow = (page: Page, label: string): Locator =>
  page.getByRole('row').filter({ has: page.getByRole('cell', { name: label, exact: true }) });

async function openTimeReport(page: Page, query = '') {
  await page.goto(`/reports/time${query}`);
  await expect(page).toHaveURL(/[?&]from=\d{4}-\d{2}-\d{2}/); // redirected to This week
  await expect(page.getByRole('table')).toBeVisible();
}

const stat = (page: Page, label: string) =>
  page.locator('p', { hasText: new RegExp(`^${label}$`) }).locator('..');

async function openActivities(page: Page, tab?: 'Sites & Apps' | 'Categories') {
  await page.goto('/reports/computer-activities');
  await expect(page.getByRole('tab', { name: 'Summary' })).toBeVisible();
  if (tab) await page.getByRole('tab', { name: tab }).click();
}

// ─── Time reports ───────────────────────────────────────────────────────────

test.describe('employee: time report', () => {
  test.use(asRole('employee'));

  test('RT-01: Summary for This Week shows only own data, matching the timesheet total', async ({
    page,
    e2e,
  }) => {
    await seedTime(e2e);
    await openTimeReport(page);

    await expect(summaryRow(page, 'E2E Project')).toContainText('2h 0m');
    await expect(summaryRow(page, 'Total')).toContainText('2h 0m');
    const ts = await getTimesheet(e2e.users.employee.id, currentWeekStart());
    expect(ts?.total_seconds).toBe(2 * 3600);
  });

  test('RT-04: another user’s id in ?users= is silently dropped', async ({ page, e2e }) => {
    await seedTime(e2e);
    await openTimeReport(page, `?groupBy=user&users=${e2e.users.manager.id}`);

    await expect(summaryRow(page, EMPLOYEE)).toContainText('2h 0m');
    await expect(summaryRow(page, MANAGER)).toHaveCount(0);
    await expect(summaryRow(page, 'Total')).toContainText('2h 0m');
  });

  test('RT-05: Project / User / Day grouping updates the table and the chart type', async ({ page, e2e }) => {
    await seedTime(e2e);
    await openTimeReport(page);
    const group = page.getByRole('radiogroup', { name: 'Group by' });

    await expect(page.getByRole('columnheader', { name: 'Project' })).toBeVisible();
    await expect(page.locator('.recharts-pie')).toBeVisible();

    await group.getByRole('radio', { name: 'User' }).click();
    await expect(page).toHaveURL(/groupBy=user/);
    await expect(page.getByRole('columnheader', { name: 'User' })).toBeVisible();
    await expect(summaryRow(page, EMPLOYEE)).toBeVisible();
    await expect(page.locator('.recharts-bar').first()).toBeVisible();

    await group.getByRole('radio', { name: 'Day' }).click();
    await expect(page).toHaveURL(/groupBy=day/);
    await expect(page.getByRole('columnheader', { name: 'Day' })).toBeVisible();
    await expect(page.locator('.recharts-bar').first()).toBeVisible();
    await expect(page.locator('.recharts-pie')).toHaveCount(0);
  });
});

test.describe('manager: time report', () => {
  test.use(asRole('manager'));

  test('RT-02: grouped by user, a manager sees self + direct reports only', async ({ page, e2e }) => {
    await seedTime(e2e);
    await openTimeReport(page, '?groupBy=user');

    await expect(summaryRow(page, MANAGER)).toContainText('3h 0m');
    await expect(summaryRow(page, EMPLOYEE)).toContainText('2h 0m');
    await expect(summaryRow(page, ADMIN)).toHaveCount(0);
  });
});

test.describe('admin: time report', () => {
  test.use(asRole('admin'));

  test('RT-03: grouped by user, an admin sees all org users', async ({ page, e2e }) => {
    await seedTime(e2e);
    await openTimeReport(page, '?groupBy=user');

    await expect(summaryRow(page, ADMIN)).toContainText('1h 0m');
    await expect(summaryRow(page, MANAGER)).toContainText('3h 0m');
    await expect(summaryRow(page, EMPLOYEE)).toContainText('2h 0m');
  });
});

// ─── Computer activities ────────────────────────────────────────────────────

test.describe('employee: computer activities', () => {
  test.use(asRole('employee'));

  test('CA-01: Summary shows own tracked vs idle time, productivity and top apps', async ({ page, e2e }) => {
    await seedActivities(e2e);
    await openActivities(page);

    await expect(stat(page, 'Tracked time')).toContainText('40m'); // 30 + 10 min, manager's 20 excluded
    await expect(stat(page, 'Idle time')).toContainText('5m');
    await expect(page.getByText('Productivity', { exact: true })).toBeVisible();
    await expect(page.getByText('Top apps', { exact: true })).toBeVisible();
    await expect(page.getByText('Top sites', { exact: true })).toBeVisible();
  });

  test('CA-04: Sites & Apps toggles Apps / Sites / Both, filters by category, sorted by time', async ({
    page,
    e2e,
  }) => {
    const { productive } = await seedActivities(e2e);
    await openActivities(page, 'Sites & Apps');
    const show = page.getByRole('radiogroup', { name: 'Show' });
    const bodyRows = page.locator('tbody tr');

    await show.getByRole('radio', { name: 'Apps' }).click();
    await expect(bodyRows.first()).toContainText('E2E Code'); // 30m before 10m
    await expect(page.getByRole('table')).toContainText('E2E Browser');
    await expect(page.getByRole('table')).not.toContainText(DOMAIN);

    await show.getByRole('radio', { name: 'Sites' }).click();
    await expect(page.getByRole('table')).toContainText(DOMAIN);
    await expect(page.getByRole('table')).not.toContainText('E2E Code');

    await show.getByRole('radio', { name: 'Both' }).click();
    await expect(page.getByRole('table')).toContainText('E2E Code');
    await expect(page.getByRole('table')).toContainText(DOMAIN);

    await page.getByRole('combobox', { name: 'Category' }).click();
    await page.getByRole('option', { name: productive.name }).click();
    await expect(page.getByRole('table')).toContainText('E2E Code');
    await expect(page.getByRole('table')).not.toContainText(DOMAIN);
  });

  test('CA-05: clicking a category card drills down to its apps and sites', async ({ page, e2e }) => {
    const { productive } = await seedActivities(e2e);
    await openActivities(page, 'Categories');

    await page.getByRole('button', { name: new RegExp(productive.name) }).first().click();
    const drill = page.getByRole('region', { name: `Apps and sites in ${productive.name}` });
    await expect(drill).toBeVisible();
    await expect(drill).toContainText('E2E Code');
    await expect(drill).not.toContainText(DOMAIN);
  });
});

test.describe('manager: computer activities', () => {
  test.use(asRole('manager'));

  test('CA-02: the People filter offers self + team only; totals include both', async ({ page, e2e }) => {
    await seedActivities(e2e);
    await openActivities(page);

    await expect(stat(page, 'Tracked time')).toContainText('1h 0m'); // manager 20m + employee 40m
    await page.getByRole('button', { name: /^People:/ }).click();
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitemcheckbox', { name: MANAGER })).toBeVisible();
    await expect(menu.getByRole('menuitemcheckbox', { name: EMPLOYEE })).toBeVisible();
    await expect(menu.getByRole('menuitemcheckbox', { name: ADMIN })).toHaveCount(0);
  });
});

test.describe('admin: computer activities', () => {
  test.use(asRole('admin'));

  test('CA-03: an admin sees org-wide activity', async ({ page, e2e }) => {
    await seedActivities(e2e);
    await openActivities(page, 'Sites & Apps');
    const table = page.getByRole('table');

    await expect(table).toContainText('E2E Admin App');
    await expect(table).toContainText('E2E Manager App');
    await expect(table).toContainText('E2E Code');
  });
});
