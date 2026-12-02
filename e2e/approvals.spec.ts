import { randomUUID } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';

import {
  getTimesheet,
  getTimesheetId,
  insertEntry,
  listNotifications,
  setTimesheetStatus,
} from './support/db';
import { addDaysKey, asRole, closeDb, expect, lastWeekStart, resetE2EData, test } from './support/fixtures';
import type { E2EState } from './support/env';

/** Team – TimeSheet Approvals — test-cases.csv AP-01 … AP-15. */

const EMPLOYEE = 'E2E Employee';
const MANAGER = 'E2E Manager';
const ADMIN = 'E2E Admin';
const QUEUE = '/team/timesheet-approvals';

test.afterAll(closeDb);
test.beforeEach(async ({ e2e }) => {
  await resetE2EData(e2e);
});

// ─── helpers ────────────────────────────────────────────────────────────────

type Who = 'employee' | 'manager' | 'admin';

/** One 2h entry in `week` for `who`, then the week set to `status`. */
async function seedWeek(
  e2e: E2EState,
  who: Who,
  week: string,
  status: 'submitted' | 'approved' = 'submitted',
  hoursPerDay: number[] = [2],
) {
  for (const [i, hours] of hoursPerDay.entries()) {
    await insertEntry({
      orgId: e2e.orgId,
      userId: e2e.users[who].id,
      projectId: e2e.projects.active,
      entryDate: addDaysKey(week, i),
      weekStart: week,
      durationSeconds: hours * 3600,
    });
  }
  await setTimesheetStatus(e2e.orgId, e2e.users[who].id, week, status);
}

async function openQueue(page: Page) {
  await page.goto(QUEUE);
  await expect(page.getByRole('heading', { name: 'TimeSheet Approvals' })).toBeVisible();
  await expect(page.getByRole('table')).toBeVisible();
}

const rowCheckbox = (page: Page, name: string, week: string) =>
  page.getByRole('checkbox', { name: `Select ${name}, week of ${week}`, exact: true });
const queueRow = (page: Page, name: string, week: string): Locator =>
  page.getByRole('row').filter({ has: rowCheckbox(page, name, week) });

async function rowAction(page: Page, name: string, week: string, action: 'Approve' | 'Reject') {
  await queueRow(page, name, week).getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

async function approveViaRow(page: Page, name: string, week: string) {
  await rowAction(page, name, week, 'Approve');
  const confirm = page.getByRole('alertdialog', { name: `Approve ${name}'s timesheet?` });
  await confirm.getByRole('button', { name: 'Approve', exact: true }).click();
}

const toast = (page: Page, text: string | RegExp) =>
  page.locator('[data-sonner-toast]').filter({ hasText: text });

// ─── Access ─────────────────────────────────────────────────────────────────

test.describe('employee', () => {
  test.use(asRole('employee'));

  test('AP-02: the approvals page redirects to /403', async ({ page }) => {
    await page.goto(QUEUE);
    await expect(page).toHaveURL(/\/403$/);
  });
});

// ─── Manager ────────────────────────────────────────────────────────────────

test.describe('manager', () => {
  test.use(asRole('manager'));

  test('AP-01: the Pending tab lists only direct reports’ submitted timesheets', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'employee', week);
    await seedWeek(e2e, 'admin', week); // admin does not report to the manager

    await openQueue(page);
    await expect(page.getByRole('tab', { name: /Pending/ })).toHaveAttribute('aria-selected', 'true');
    await expect(queueRow(page, EMPLOYEE, week)).toBeVisible();
    await expect(queueRow(page, EMPLOYEE, week)).toContainText('Submitted');
    await expect(rowCheckbox(page, ADMIN, week)).toHaveCount(0);
  });

  test('AP-03: approving one timesheet sets it approved and notifies the employee', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'employee', week);

    await openQueue(page);
    await approveViaRow(page, EMPLOYEE, week);

    await expect(toast(page, `Approved ${EMPLOYEE}'s timesheet`)).toBeVisible();
    await expect(rowCheckbox(page, EMPLOYEE, week)).toHaveCount(0); // left the Pending tab
    expect((await getTimesheet(e2e.users.employee.id, week))?.status).toBe('approved');
    expect(await listNotifications(e2e.users.employee.id)).toContainEqual({
      type: 'timesheet_approved',
      link: `/track/timesheet?week=${week}`,
    });
  });

  test('AP-04: rejecting with "Incorrect hours" notifies the employee, who can then edit', async ({
    page,
    pageAs,
    e2e,
  }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'employee', week);

    await openQueue(page);
    await rowAction(page, EMPLOYEE, week, 'Reject');
    const dialog = page.getByRole('dialog', { name: 'Reject timesheet' });
    await dialog.getByRole('combobox', { name: 'Reason' }).click();
    await page.getByRole('option', { name: 'Incorrect hours', exact: true }).click();
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();

    await expect(toast(page, `Rejected ${EMPLOYEE}'s timesheet`)).toBeVisible();
    const ts = await getTimesheet(e2e.users.employee.id, week);
    expect(ts).toMatchObject({ status: 'rejected', rejection_reason: 'Incorrect hours' });
    expect(await listNotifications(e2e.users.employee.id)).toContainEqual({
      type: 'timesheet_rejected',
      link: `/track/timesheet?week=${week}`,
    });

    const employee = await pageAs('employee');
    await employee.goto(`/track/timesheet?week=${week}`);
    await expect(employee.getByRole('status').filter({ hasText: 'Rejected:' })).toContainText(
      'Incorrect hours',
    );
    await expect(employee.getByRole('button', { name: 'Add entry', exact: true })).toBeVisible();
  });

  test('AP-05: rejecting needs a reason, and "Other" needs a note', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'employee', week);

    await openQueue(page);
    await rowAction(page, EMPLOYEE, week, 'Reject');
    const dialog = page.getByRole('dialog', { name: 'Reject timesheet' });
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(dialog.getByText('Choose a reason')).toBeVisible();

    await dialog.getByRole('combobox', { name: 'Reason' }).click();
    await page.getByRole('option', { name: 'Other', exact: true }).click();
    await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(dialog.getByText('Note is required for "Other" reason')).toBeVisible();

    await expect(dialog).toBeVisible();
    expect((await getTimesheet(e2e.users.employee.id, week))?.status).toBe('submitted');
  });

  test('AP-06: selecting 3 weeks and "Approve selected" approves all and notifies per week', async ({
    page,
    e2e,
  }) => {
    const weeks = [lastWeekStart(), addDaysKey(lastWeekStart(), -7), addDaysKey(lastWeekStart(), -14)];
    for (const w of weeks) await seedWeek(e2e, 'employee', w);

    await openQueue(page);
    for (const w of weeks) await rowCheckbox(page, EMPLOYEE, w).check();
    const bar = page.getByRole('region', { name: 'Bulk actions' });
    await expect(bar).toContainText('3 selected');
    await bar.getByRole('button', { name: 'Approve selected' }).click();
    await page
      .getByRole('alertdialog', { name: 'Approve 3 timesheets?' })
      .getByRole('button', { name: 'Approve 3' })
      .click();

    await expect(toast(page, 'Approved 3 timesheets')).toBeVisible();
    for (const w of weeks) {
      expect((await getTimesheet(e2e.users.employee.id, w))?.status).toBe('approved');
    }
    const approvedNotes = (await listNotifications(e2e.users.employee.id)).filter(
      (n) => n.type === 'timesheet_approved',
    );
    expect(approvedNotes).toHaveLength(3);
  });

  test('AP-07: bulk approving a mix of submitted and already-approved is a partial success', async ({
    page,
    e2e,
  }) => {
    const [w1, w2] = [lastWeekStart(), addDaysKey(lastWeekStart(), -7)];
    await seedWeek(e2e, 'employee', w1);
    await seedWeek(e2e, 'employee', w2);

    await openQueue(page);
    await rowCheckbox(page, EMPLOYEE, w1).check();
    await rowCheckbox(page, EMPLOYEE, w2).check();
    // Someone else approves w2 while it is still selected here.
    await setTimesheetStatus(e2e.orgId, e2e.users.employee.id, w2, 'approved');

    await page.getByRole('region', { name: 'Bulk actions' }).getByRole('button', { name: 'Approve selected' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Approve 2' }).click();

    const result = toast(page, 'Approved 1, 1 failed');
    await expect(result).toBeVisible();
    await expect(result).toContainText('Already approved');
    expect((await getTimesheet(e2e.users.employee.id, w1))?.status).toBe('approved');
  });

  test('AP-08: bulk approve API rejects more than 50 ids', async ({ page }) => {
    await openQueue(page); // fresh Clerk session cookie for the API call
    const res = await page.request.post('/api/team/timesheet-approvals/bulk-approve', {
      data: { timesheetIds: Array.from({ length: 51 }, () => randomUUID()) },
    });
    expect(res.status()).toBe(400);
    expect(JSON.stringify(await res.json())).toContain('Max 50 at a time');
  });

  test('AP-09: approving a timesheet that was already approved (second tab) is a conflict', async ({
    page,
    e2e,
  }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'employee', week);
    const tab2 = await page.context().newPage();
    await openQueue(page);
    await openQueue(tab2);

    await approveViaRow(page, EMPLOYEE, week);
    await expect(toast(page, `Approved ${EMPLOYEE}'s timesheet`)).toBeVisible();

    await approveViaRow(tab2, EMPLOYEE, week);
    await expect(toast(tab2, /already approved/i)).toBeVisible();
    await tab2.close();
  });

  test('AP-10: unlocking an approved timesheet returns it to draft and notifies the employee', async ({
    page,
    e2e,
  }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'employee', week, 'approved');

    await openQueue(page);
    await page.getByRole('tab', { name: 'Approved' }).click();
    await queueRow(page, EMPLOYEE, week).getByText(EMPLOYEE).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Unlock' }).click();
    const confirm = page.getByRole('alertdialog', { name: `Unlock ${EMPLOYEE}'s timesheet?` });
    await confirm.getByLabel(/Reason/).fill('Missing Friday');
    await confirm.getByRole('button', { name: 'Unlock' }).click();

    await expect(toast(page, `Unlocked ${EMPLOYEE}'s timesheet`)).toBeVisible();
    expect((await getTimesheet(e2e.users.employee.id, week))?.status).toBe('draft');
    expect(await listNotifications(e2e.users.employee.id)).toContainEqual({
      type: 'timesheet_unlocked',
      link: `/track/timesheet?week=${week}`,
    });
  });

  test('AP-11: a manager cannot approve their own timesheet (not queued; API refuses)', async ({
    page,
    e2e,
  }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'manager', week);
    const id = await getTimesheetId(e2e.users.manager.id, week);

    await openQueue(page);
    await expect(rowCheckbox(page, MANAGER, week)).toHaveCount(0);

    const res = await page.request.post('/api/team/timesheet-approvals/bulk-approve', {
      data: { timesheetIds: [id] },
    });
    const body = (await res.json()) as { data?: { approved: string[]; failed: { reason: string }[] } };
    expect(body.data?.approved).toEqual([]);
    expect(body.data?.failed[0]?.reason).toBe('Your own timesheet must be reviewed by an admin');
    expect((await getTimesheet(e2e.users.manager.id, week))?.status).toBe('submitted');
  });

  test('AP-13: a week over the weekly capacity shows the Overtime badge', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'employee', week, 'submitted', [9, 9, 9, 9, 9]); // 45h > 40h

    await openQueue(page);
    await expect(queueRow(page, EMPLOYEE, week)).toContainText('Overtime');
    await expect(queueRow(page, EMPLOYEE, week)).toContainText('45h 0m');
  });

  test('AP-14: the History tab lists the decision with a timestamp', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'employee', week);

    await openQueue(page);
    await approveViaRow(page, EMPLOYEE, week);
    await expect(toast(page, `Approved ${EMPLOYEE}'s timesheet`)).toBeVisible();

    await page.getByRole('tab', { name: 'History' }).click();
    const latest = page.getByRole('listitem').filter({ hasText: `${MANAGER} approved ${EMPLOYEE}` }).first();
    await expect(latest).toBeVisible();
    await expect(latest.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);
  });

  test('AP-15: an empty Pending tab shows a friendly message', async ({ page }) => {
    await openQueue(page);
    await expect(
      page.getByText("You're all caught up — no timesheets are waiting for approval."),
    ).toBeVisible();
  });
});

// ─── Admin ──────────────────────────────────────────────────────────────────

test.describe('admin', () => {
  test.use(asRole('admin'));

  test('AP-12: the admin queue includes the manager’s own timesheet and can approve it', async ({
    page,
    e2e,
  }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, 'manager', week);

    await openQueue(page);
    // The admin sees the whole org: narrow to the e2e manager.
    await page.getByRole('combobox', { name: 'Filter by employee' }).click();
    await page.getByRole('option', { name: MANAGER, exact: true }).click();
    await approveViaRow(page, MANAGER, week);

    await expect(toast(page, `Approved ${MANAGER}'s timesheet`)).toBeVisible();
    expect((await getTimesheet(e2e.users.manager.id, week))?.status).toBe('approved');
  });
});
