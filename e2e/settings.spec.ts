import type { Page } from '@playwright/test';
import { formatInTimeZone } from 'date-fns-tz';

import {
  getAttendance,
  restoreOrgSettings,
  restoreUserSettings,
  setUserClock,
  snapshotOrgSettings,
  sql,
  type OrgSettingsSnapshot,
} from './support/db';
import { asRole, closeDb, expect, resetE2EData, test } from './support/fixtures';

/**
 * Settings → Organization — test-cases.csv ST-01 … ST-05.
 *
 * The e2e users share the real org, so every test snapshots the org settings
 * first and restores them afterwards. Org settings are saved through a Server
 * Action (there is no PATCH /api/settings/org), so the "400" cases are checked
 * as UI validation; the same Zod rules are unit-tested in
 * lib/validations/settings.test.ts.
 */

const ORG = '/settings/org';
let snapshot: OrgSettingsSnapshot;

test.afterAll(closeDb);
test.beforeEach(async ({ e2e }) => {
  await resetE2EData(e2e);
  snapshot = await snapshotOrgSettings(e2e.orgId);
});
test.afterEach(async ({ e2e }) => {
  await restoreOrgSettings(e2e.orgId, snapshot);
  await restoreUserSettings(Object.values(e2e.users).map((u) => u.id));
});

// ─── helpers ────────────────────────────────────────────────────────────────

async function openTab(page: Page, tab: 'attendance' | 'screenshots' | 'agent') {
  await page.goto(`${ORG}?tab=${tab}`);
  await expect(page.getByRole('tab', { selected: true })).toBeVisible();
}

const saveButton = (page: Page) => page.getByRole('button', { name: 'Save changes' });
const toast = (page: Page, text: string | RegExp) =>
  page.locator('[data-sonner-toast]').filter({ hasText: text });

/** A fixed-offset zone where the current local time is within ±30 min of `minutes`. */
function zoneWhereNowIs(minutes: number, now = new Date()): string {
  const utc = now.getUTCHours() * 60 + now.getUTCMinutes();
  let offset = Math.round((minutes - utc) / 60);
  while (offset > 14) offset -= 24;
  while (offset < -12) offset += 24;
  if (offset === 0) return 'Etc/UTC';
  return offset > 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`;
}

// ─── Admin ──────────────────────────────────────────────────────────────────

test.describe('admin', () => {
  test.use(asRole('admin'));

  test('ST-01: saving office hours / grace / lunch is applied to the next clock-in', async ({
    page,
    pageAs,
    e2e,
  }) => {
    await openTab(page, 'attendance');
    // New day: 11:00–20:00, 10 min grace, lunch 14:00–15:00.
    await page.getByLabel('Office end').fill('20:00');
    await page.getByLabel('Office start').fill('11:00');
    await page.getByLabel('Grace period (minutes)').fill('10');
    await page.getByLabel('Lunch end').fill('15:00');
    await page.getByLabel('Lunch start').fill('14:00');
    await saveButton(page).click();

    await expect(toast(page, 'Attendance settings saved')).toBeVisible();
    const [org] = await sql()<
      { s: string; e: string; g: number; ls: string; le: string }[]
    >`select office_start_time::text as s, office_end_time::text as e, grace_period_minutes as g,
             lunch_start_time::text as ls, lunch_end_time::text as le
      from organizations where id = ${e2e.orgId}`;
    expect(org).toEqual({ s: '11:00:00', e: '20:00:00', g: 10, ls: '14:00:00', le: '15:00:00' });

    // ~10:00 local is late under a 09:00 start but on time under the new 11:00 start.
    const tz = zoneWhereNowIs(10 * 60);
    await setUserClock(e2e.users.employee.id, { timezone: tz, workingDays: [0, 1, 2, 3, 4, 5, 6] });
    const employee = await pageAs('employee');
    await employee.goto('/attendance/time-clock');
    await employee.getByRole('button', { name: 'Clock In' }).click();
    await expect(toast(employee, 'Clocked in. Have a good day!')).toBeVisible();
    const today = formatInTimeZone(new Date(), tz, 'yyyy-MM-dd');
    expect(await getAttendance(e2e.users.employee.id, today)).toMatchObject({
      status: 'present',
      late_minutes: 0,
    });
  });

  test('ST-03: office end before start is rejected; times are HH:MM only', async ({ page }) => {
    await openTab(page, 'attendance');
    await page.getByLabel('Office start').fill('09:00');
    await page.getByLabel('Office end').fill('08:00');

    await expect(page.getByText('Office end must be after start')).toBeVisible();
    await expect(saveButton(page)).toBeDisabled();
    // Free text like "9am" can't be entered: the browser only accepts HH:MM.
    await expect(page.getByLabel('Office start')).toHaveAttribute('type', 'time');
  });

  test('ST-04: screenshot interval is limited to 5–30 min and retention to 7–90 days', async ({ page }) => {
    await openTab(page, 'screenshots');
    const interval = page.getByLabel('Interval');
    await expect(interval).toHaveAttribute('min', '5');
    await expect(interval).toHaveAttribute('max', '30');

    const retention = page.getByLabel('Retention (days)');
    for (const bad of ['6', '91']) {
      await retention.fill(bad);
      await expect(page.getByText('7–90 days', { exact: true })).toBeVisible();
      await expect(saveButton(page)).toBeDisabled();
    }
  });

  test('ST-05: more than 50 sensitive patterns are refused', async ({ page, e2e }) => {
    await openTab(page, 'agent');
    const input = page.getByLabel('Add pattern');
    const many = Array.from({ length: 51 }, (_, i) => `e2e-pattern-${i + 1}`).join(',');
    await input.fill(many);
    await input.press('Enter');

    await expect(page.getByRole('alert').filter({ hasText: 'At most 50 patterns' })).toBeVisible();
    await expect(page.getByText('50/50')).toBeVisible();
    await expect(input).toBeDisabled();
    // Nothing is saved until "Save changes".
    const [org] = await sql()<{ n: number }[]>`
      select coalesce(array_length(sensitive_patterns, 1), 0) as n from organizations where id = ${e2e.orgId}`;
    expect(org!.n).toBeLessThan(50);
  });
});

// ─── Manager ────────────────────────────────────────────────────────────────

test.describe('manager', () => {
  test.use(asRole('manager'));

  test('ST-02: org settings redirect a manager to /403', async ({ page }) => {
    await page.goto(ORG);
    await expect(page).toHaveURL(/\/403$/);
  });
});
