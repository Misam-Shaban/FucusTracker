import type { Page } from '@playwright/test';

import { insertEntry, setTimesheetStatus } from './support/db';
import { asRole, closeDb, currentWeekStart, expect, lastWeekStart, resetE2EData, test, todayKey } from './support/fixtures';

/** Dashboard (`/`) — test-cases.csv DB-01 … DB-03: each role gets its own layout. */

test.afterAll(closeDb);
test.beforeEach(async ({ e2e }) => {
  await resetE2EData(e2e);
});

const main = (page: Page) => page.getByRole('main');
const cardTitle = (page: Page, title: string) => main(page).getByText(title, { exact: true }).first();

async function openDashboard(page: Page) {
  await page.goto('/');
  await expect(main(page).getByText(/^Good (morning|afternoon|evening), /)).toBeVisible();
}

test.describe('employee', () => {
  test.use(asRole('employee'));

  test('DB-01: employee layout — greeting, timer, week, attendance, recent entries, notifications, actions', async ({
    page,
    e2e,
  }) => {
    await insertEntry({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      projectId: e2e.projects.active,
      entryDate: todayKey(),
      weekStart: currentWeekStart(),
      durationSeconds: 3600,
      description: 'E2E DB-01 entry',
    });
    await openDashboard(page);

    await expect(main(page).getByText(/^Good (morning|afternoon|evening), E2E/)).toBeVisible();
    for (const title of ['Today’s timer', 'This week', 'Attendance today', 'Recent entries', 'Notifications']) {
      await expect(cardTitle(page, title)).toBeVisible();
    }
    await expect(main(page).getByText('E2E DB-01 entry')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'View timesheet' })).toHaveAttribute('href', '/track/timesheet');
    // Manager / admin cards are not shown.
    await expect(main(page).getByText('Approvals pending', { exact: true })).toHaveCount(0);
    await expect(main(page).getByRole('region', { name: 'Organization snapshot' })).toHaveCount(0);
  });
});

test.describe('manager', () => {
  test.use(asRole('manager'));

  test('DB-02: manager layout — pending approvals count, team today, team week chart, projects', async ({
    page,
    e2e,
  }) => {
    const week = lastWeekStart();
    await insertEntry({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      projectId: e2e.projects.active,
      entryDate: week,
      weekStart: week,
      durationSeconds: 2 * 3600,
    });
    await setTimesheetStatus(e2e.orgId, e2e.users.employee.id, week, 'submitted');
    await openDashboard(page);

    for (const title of ['Approvals pending', 'Team today', 'Team hours this week', 'Projects this week']) {
      await expect(cardTitle(page, title)).toBeVisible();
    }
    await expect(main(page)).toContainText('1 timesheet awaiting approval');
    // "Team today" table (the chart also renders a screen-reader-only table).
    const teamToday = main(page).getByRole('table').filter({ hasText: 'Clock in' });
    await expect(teamToday).toContainText('E2E Employee');
    await expect(main(page).getByRole('region', { name: 'Organization snapshot' })).toHaveCount(0);
  });
});

test.describe('admin', () => {
  test.use(asRole('admin'));

  test('DB-03: admin layout — org snapshot cards and activity feed', async ({ page }) => {
    await openDashboard(page);

    const snapshot = main(page).getByRole('region', { name: 'Organization snapshot' });
    await expect(snapshot).toBeVisible();
    for (const label of ['Active users', 'Hours this week', 'Pending approvals', 'Active projects']) {
      await expect(snapshot.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(cardTitle(page, 'Recent activity')).toBeVisible();
    await expect(cardTitle(page, 'Hours this week by team')).toBeVisible();
  });
});
