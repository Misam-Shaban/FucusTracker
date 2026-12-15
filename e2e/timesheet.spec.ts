import type { Locator, Page } from '@playwright/test';

import {
  backdateRunningTimer,
  getTimesheet,
  insertEntry,
  listEntries,
  listNotifications,
  setTimesheetStatus,
} from './support/db';
import {
  addDaysKey,
  asRole,
  closeDb,
  currentWeekStart,
  expect,
  lastWeekStart,
  resetE2EData,
  test,
  todayKey,
} from './support/fixtures';

/** TimeSheet — test-cases.csv TS-01 … TS-25. */

const PROJECT = 'E2E Project';
const ARCHIVED = 'E2E Archived Project';

test.afterAll(closeDb);
test.beforeEach(async ({ e2e }) => {
  await resetE2EData(e2e);
});

// ─── helpers ────────────────────────────────────────────────────────────────

async function openWeek(page: Page, weekStart: string) {
  await page.goto(`/track/timesheet?week=${weekStart}`);
  await expect(page.getByRole('heading', { name: 'TimeSheet', exact: true })).toBeVisible();
  // Grid (or its empty row) is rendered once both queries resolve.
  await expect(page.getByRole('table')).toBeVisible();
}

async function openAddDialog(page: Page, date: string): Promise<Locator> {
  await page.getByRole('button', { name: `Add entry on ${date}`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add time entry' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function chooseProject(page: Page, dialog: Locator, name: string) {
  await dialog.getByRole('combobox', { name: 'Project' }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

async function fillRange(dialog: Locator, start: string, end: string) {
  await dialog.getByLabel('Start', { exact: true }).fill(start);
  await dialog.getByLabel('End', { exact: true }).fill(end);
}

async function useDuration(dialog: Locator, value: string) {
  await dialog.getByRole('radio', { name: 'Duration' }).click();
  await dialog.getByLabel('Duration', { exact: true }).fill(value);
}

const projectRow = (page: Page, name: string) => page.getByRole('row').filter({ hasText: name });
const toast = (page: Page, text: string | RegExp) =>
  page.locator('[data-sonner-toast]').filter({ hasText: text });

// ─── Manual entries ─────────────────────────────────────────────────────────

test.describe('employee: manual entries', () => {
  test.use(asRole('employee'));

  test('TS-01: start/end entry saves with a 2h duration and updates grid + totals', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    await chooseProject(page, dialog, PROJECT);
    await fillRange(dialog, '09:00', '11:00');
    await dialog.getByLabel('Description').fill('TS-01 manual entry');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(toast(page, 'Entry added')).toBeVisible();
    await expect(dialog).toBeHidden();
    const row = projectRow(page, PROJECT);
    await expect(row.getByRole('button', { name: `Add time to ${PROJECT} on ${week}` })).toHaveText('2:00');
    await expect(row.getByRole('cell').last()).toHaveText('2:00');

    const [entry] = await listEntries(e2e.users.employee.id);
    expect(entry).toMatchObject({ duration_seconds: 7200, entry_date: week, source: 'manual', is_idle: false });
    expect((await getTimesheet(e2e.users.employee.id, week))?.total_seconds).toBe(7200);
  });

  test('TS-02: duration-only entry (1.5h) saves without start/end', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    await chooseProject(page, dialog, PROJECT);
    await useDuration(dialog, '1.5');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(toast(page, 'Entry added')).toBeVisible();
    await expect(projectRow(page, PROJECT).getByRole('cell').last()).toHaveText('1:30');
    const [entry] = await listEntries(e2e.users.employee.id);
    expect(entry).toMatchObject({ duration_seconds: 5400, start_time: null, end_time: null });
  });

  test('TS-03: no times and no duration shows a validation error', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    await chooseProject(page, dialog, PROJECT);
    await useDuration(dialog, '');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText(/Enter a duration/)).toBeVisible();

    // Range mode with both times cleared is rejected too.
    await dialog.getByRole('radio', { name: 'Start / end' }).click();
    await fillRange(dialog, '', '');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Enter a start time')).toBeVisible();

    await expect(dialog).toBeVisible();
    expect(await listEntries(e2e.users.employee.id)).toHaveLength(0);
  });

  // Wall-clock end < start means "ends next day" (TS-23 / timesheet.md §9), so the
  // invalid case in the UI is end == start (zero length).
  test('TS-04: end time equal to start time is rejected', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    await chooseProject(page, dialog, PROJECT);
    await fillRange(dialog, '09:00', '09:00');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(dialog.getByText('End time must be after start time')).toBeVisible();
    expect(await listEntries(e2e.users.employee.id)).toHaveLength(0);
  });

  test('TS-05: overlapping entry on the same day is rejected with a conflict', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await insertEntry({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      projectId: e2e.projects.active,
      entryDate: week,
      weekStart: week,
      start: '09:00',
      end: '11:00',
    });
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    await chooseProject(page, dialog, PROJECT);
    await fillRange(dialog, '10:00', '12:00');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(toast(page, /Overlaps an existing entry on .* \(09:00 AM–11:00 AM\)/)).toBeVisible();
    await expect(dialog).toBeVisible();
    expect(await listEntries(e2e.users.employee.id)).toHaveLength(1);
  });

  test('TS-06: an entry dated tomorrow is rejected', async ({ page, e2e }) => {
    const today = todayKey();
    await openWeek(page, currentWeekStart());
    await page.getByRole('button', { name: 'Add entry', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Add time entry' });
    await chooseProject(page, dialog, PROJECT);
    // The date picker caps at today; typing past it must still be refused by the server.
    await expect(dialog.getByLabel('Date')).toHaveAttribute('max', today);
    await dialog.getByLabel('Date').fill(addDaysKey(today, 1));
    await useDuration(dialog, '1');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(toast(page, 'Entry date cannot be in the future')).toBeVisible();
    expect(await listEntries(e2e.users.employee.id)).toHaveLength(0);
  });

  test('TS-07: description is capped at 500 characters', async ({ page }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    const description = dialog.getByLabel('Description');
    await description.fill('x'.repeat(501));
    await expect(description).toHaveAttribute('maxlength', '500');
    expect((await description.inputValue()).length).toBe(500);
  });

  test('TS-22: archived projects are not offered in the project dropdown', async ({ page }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    await dialog.getByRole('combobox', { name: 'Project' }).click();
    await expect(page.getByRole('option', { name: PROJECT, exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: ARCHIVED, exact: true })).toHaveCount(0);
  });

  test('TS-23: 23:00–01:00 crosses midnight: allowed, dated on the start day, 2h', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    await chooseProject(page, dialog, PROJECT);
    await fillRange(dialog, '23:00', '01:00');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(toast(page, 'Entry added')).toBeVisible();
    const [entry] = await listEntries(e2e.users.employee.id);
    expect(entry).toMatchObject({ entry_date: week, duration_seconds: 7200 });
  });

  test('TS-24: closing the dialog with unsaved changes asks for confirmation', async ({ page }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    const dialog = await openAddDialog(page, week);
    await dialog.getByLabel('Description').fill('unsaved');

    let message = '';
    page.once('dialog', (d) => {
      message = d.message();
      void d.dismiss(); // keep editing
    });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect(message).toBe('Discard unsaved changes?');
    await expect(dialog).toBeVisible();

    page.once('dialog', (d) => void d.accept());
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  });
});

// ─── Week navigation, overtime, idle ───────────────────────────────────────

test.describe('employee: week view', () => {
  test.use(asRole('employee'));

  test('TS-12: prev / next / this-week navigation shows the right Mon–Sun range', async ({ page, e2e }) => {
    const current = currentWeekStart();
    const prev = addDaysKey(current, -7);
    await insertEntry({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      projectId: e2e.projects.active,
      entryDate: addDaysKey(prev, 2),
      weekStart: prev,
      durationSeconds: 3600,
    });

    await openWeek(page, current);
    await expect(page.getByRole('button', { name: 'Next week' })).toBeDisabled();
    await expect(page.getByRole('link', { name: 'This week' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Previous week' }).click();
    await expect(page).toHaveURL(`/track/timesheet?week=${prev}`);
    // Header columns are Mon..Sun of that week; the seeded Wednesday entry shows.
    await expect(page.getByRole('link', { name: /^Mon/ })).toHaveAttribute('href', `/track/timesheet/day/${prev}`);
    await expect(page.getByRole('link', { name: /^Sun/ })).toHaveAttribute(
      'href',
      `/track/timesheet/day/${addDaysKey(prev, 6)}`,
    );
    await expect(projectRow(page, PROJECT).getByRole('cell').last()).toHaveText('1:00');

    await page.getByRole('link', { name: 'Next week' }).click();
    await expect(page).toHaveURL(`/track/timesheet?week=${current}`);
    await expect(page.getByText('No time logged this week.')).toBeVisible();

    await page.goto(`/track/timesheet?week=${addDaysKey(current, -21)}`);
    await page.getByRole('link', { name: 'This week' }).click();
    await expect(page).toHaveURL(`/track/timesheet?week=${current}`);
  });

  test('TS-18: >8h in a day and >40h in a week are flagged as overtime', async ({ page, e2e }) => {
    const week = lastWeekStart();
    // 9h on Monday, then 8h Tue–Fri → 41h for the week.
    for (let i = 0; i < 5; i++) {
      await insertEntry({
        orgId: e2e.orgId,
        userId: e2e.users.employee.id,
        projectId: e2e.projects.active,
        entryDate: addDaysKey(week, i),
        weekStart: week,
        durationSeconds: (i === 0 ? 9 : 8) * 3600,
      });
    }
    await openWeek(page, week);
    await expect(page.getByLabel('Overtime', { exact: true })).toHaveCount(1);
    await expect(page.getByLabel('Weekly overtime')).toBeVisible();
  });

  test('TS-19/TS-21: idle time is listed separately, excluded from totals, and can be converted', async ({
    page,
    e2e,
  }) => {
    const week = lastWeekStart();
    const base = { orgId: e2e.orgId, userId: e2e.users.employee.id, weekStart: week };
    await insertEntry({ ...base, projectId: e2e.projects.active, entryDate: week, start: '09:00', end: '11:00' });
    await insertEntry({ ...base, projectId: null, entryDate: week, start: '13:00', end: '14:00', isIdle: true, source: 'desktop_agent' });

    await openWeek(page, week);
    // TS-21: only the 2h work entry counts.
    await expect(projectRow(page, PROJECT).getByRole('cell').last()).toHaveText('2:00');
    await expect(page.getByRole('row').filter({ hasText: /^Total/ }).getByRole('cell').last()).toContainText('2:00');

    // TS-19: convert the away time to the project.
    await page.getByRole('button', { name: 'Convert', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Convert away time' });
    await chooseProject(page, dialog, PROJECT);
    await dialog.getByRole('button', { name: 'Convert' }).click();
    await expect(toast(page, 'Away time converted')).toBeVisible();
    await expect(projectRow(page, PROJECT).getByRole('cell').last()).toHaveText('3:00');

    const idle = (await listEntries(e2e.users.employee.id)).find((e) => e.source === 'desktop_agent');
    expect(idle).toMatchObject({ is_idle: false, project_id: e2e.projects.active });
    expect((await getTimesheet(e2e.users.employee.id, week))?.total_seconds).toBe(3 * 3600);
  });

  test('TS-20: deleting an idle entry removes it and leaves totals unchanged', async ({ page, e2e }) => {
    const week = lastWeekStart();
    const base = { orgId: e2e.orgId, userId: e2e.users.employee.id, weekStart: week, entryDate: week };
    await insertEntry({ ...base, projectId: e2e.projects.active, start: '09:00', end: '11:00' });
    await insertEntry({ ...base, projectId: null, start: '13:00', end: '14:00', isIdle: true, source: 'desktop_agent' });

    await openWeek(page, week);
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Delete away time' }).click();
    await expect(toast(page, 'Away time deleted')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete away time' })).toHaveCount(0);
    await expect(projectRow(page, PROJECT).getByRole('cell').last()).toHaveText('2:00');

    const entries = await listEntries(e2e.users.employee.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.is_idle).toBe(false);
  });
});

// ─── Timer ──────────────────────────────────────────────────────────────────

test.describe('employee: timer', () => {
  test.use(asRole('employee'));

  async function startTimer(page: Page, description: string) {
    await page.getByRole('button', { name: 'Start timer' }).click();
    const dialog = page.getByRole('dialog', { name: 'Start timer' });
    await chooseProject(page, dialog, PROJECT);
    await dialog.getByLabel('Description').fill(description);
    await dialog.getByRole('button', { name: 'Start' }).click();
    await expect(toast(page, 'Timer started')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stop timer' })).toBeVisible();
  }

  test('TS-08: start then stop creates a timer entry with the elapsed duration', async ({ page, e2e }) => {
    await page.goto('/track/timesheet');
    await startTimer(page, 'TS-08 timer');
    // Pretend it has been running ~2 minutes (avoids a 60s+ sleep).
    await backdateRunningTimer(e2e.users.employee.id, 120);

    await page.getByRole('button', { name: 'Stop timer' }).click();
    await expect(toast(page, /^Saved 2m$/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible();

    const [entry] = await listEntries(e2e.users.employee.id);
    expect(entry).toMatchObject({ source: 'timer', description: 'TS-08 timer', project_id: e2e.projects.active });
    expect(entry!.end_time).not.toBeNull();
    expect(entry!.duration_seconds).toBeGreaterThanOrEqual(120);
    expect(entry!.duration_seconds).toBeLessThan(180);
  });

  test('TS-09: starting a second timer while one runs is refused', async ({ page, e2e }) => {
    await page.goto('/track/timesheet');
    // The header has no Start button while a timer runs, so simulate a second
    // tab: open the Start dialog here, start a timer "elsewhere", then submit.
    await page.getByRole('button', { name: 'Start timer' }).click();
    const dialog = page.getByRole('dialog', { name: 'Start timer' });
    await chooseProject(page, dialog, PROJECT);

    const other = await page.context().newPage();
    await other.goto('/track/timesheet');
    await startTimer(other, 'first timer');
    await other.close();

    await dialog.getByRole('button', { name: 'Start' }).click();
    await expect(toast(page, 'A timer is already running. Stop it first.')).toBeVisible();
    const running = (await listEntries(e2e.users.employee.id)).filter((e) => e.end_time === null);
    expect(running).toHaveLength(1);
  });

  test('TS-10: a running timer survives a reload; elapsed is computed from its start', async ({ page, e2e }) => {
    await page.goto('/track/timesheet');
    await startTimer(page, 'TS-10');
    await backdateRunningTimer(e2e.users.employee.id, 3600 + 125);

    await page.reload();
    await expect(page.getByRole('button', { name: 'Stop timer' })).toBeVisible();
    await expect(page.getByText(/^01:02:\d\d$/)).toBeVisible();
  });

  test('TS-11: stopping within 60s offers to discard the entry', async ({ page, e2e }) => {
    await page.goto('/track/timesheet');
    await startTimer(page, 'TS-11');
    await page.getByRole('button', { name: 'Stop timer' }).click();

    const prompt = page.getByRole('alertdialog', { name: 'Very short timer' });
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Discard' }).click();
    await expect(toast(page, 'Timer discarded')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible();
    expect(await listEntries(e2e.users.employee.id)).toHaveLength(0);
  });
});

// ─── Submit lifecycle ──────────────────────────────────────────────────────

test.describe('employee: submit', () => {
  test.use(asRole('employee'));

  const seedWeek = async (e2e: import('./support/env').E2EState, week: string) =>
    insertEntry({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      projectId: e2e.projects.active,
      entryDate: week,
      weekStart: week,
      start: '09:00',
      end: '11:00',
    });

  test('TS-13: submitting a draft week locks it and notifies the manager', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, week);
    await openWeek(page, week);

    await page.getByRole('button', { name: 'Submit week' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Submit timesheet?' });
    await expect(confirm).toContainText('1 entry, 2h 0m');
    await confirm.getByRole('button', { name: 'Submit' }).click();

    await expect(toast(page, 'Timesheet submitted for approval')).toBeVisible();
    await expect(page.getByText('Submitted — waiting for approval.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add entry', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: `Add entry on ${week}` })).toHaveCount(0);

    expect((await getTimesheet(e2e.users.employee.id, week))?.status).toBe('submitted');
    const notes = await listNotifications(e2e.users.manager.id);
    expect(notes).toContainEqual({
      type: 'timesheet_submitted',
      link: `/team/timesheet-approvals?week=${week}`,
    });
  });

  test('TS-14: entries in a submitted week cannot be edited or deleted', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, week);
    await setTimesheetStatus(e2e.orgId, e2e.users.employee.id, week, 'submitted');

    await page.goto(`/track/timesheet/day/${week}`);
    await expect(page.getByText('09:00')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit entry' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Delete entry' })).toHaveCount(0);
  });

  test('TS-15: submitting a week with no entries is blocked', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await openWeek(page, week);
    await page.getByRole('button', { name: 'Submit week' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit' }).click();

    await expect(toast(page, 'Add at least one time entry before submitting')).toBeVisible();
    expect((await getTimesheet(e2e.users.employee.id, week))?.status ?? 'draft').toBe('draft');
  });

  test('TS-16: submitting the same week from a second tab is a conflict', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, week);
    const tab2 = await page.context().newPage();
    await openWeek(page, week);
    await openWeek(tab2, week);

    await page.getByRole('button', { name: 'Submit week' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit' }).click();
    await expect(toast(page, 'Timesheet submitted for approval')).toBeVisible();

    await tab2.getByRole('button', { name: 'Submit week' }).click();
    await tab2.getByRole('alertdialog').getByRole('button', { name: 'Submit' }).click();
    await expect(toast(tab2, /already submitted/i)).toBeVisible();
    await tab2.close();
  });

  test('TS-17: a rejected week shows the reason, is editable, and can be resubmitted', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await seedWeek(e2e, week);
    await setTimesheetStatus(e2e.orgId, e2e.users.employee.id, week, 'rejected', 'Incorrect hours');

    await openWeek(page, week);
    await expect(page.getByRole('status').filter({ hasText: 'Rejected:' })).toContainText('Incorrect hours');
    await expect(page.getByRole('button', { name: 'Add entry', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Resubmit' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Submit' }).click();
    await expect(toast(page, 'Timesheet submitted for approval')).toBeVisible();
    expect((await getTimesheet(e2e.users.employee.id, week))?.status).toBe('submitted');
  });
});

// ─── Manager ────────────────────────────────────────────────────────────────

test.describe('manager', () => {
  test.use(asRole('manager'));

  test('TS-25: a manager can edit their own submitted entry', async ({ page, e2e }) => {
    const week = lastWeekStart();
    await insertEntry({
      orgId: e2e.orgId,
      userId: e2e.users.manager.id,
      projectId: e2e.projects.active,
      entryDate: week,
      weekStart: week,
      start: '09:00',
      end: '10:00',
      description: 'before',
    });
    await setTimesheetStatus(e2e.orgId, e2e.users.manager.id, week, 'submitted');

    await page.goto(`/track/timesheet/day/${week}`);
    await page.getByRole('button', { name: 'Edit entry' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit time entry' });
    await dialog.getByLabel('Description').fill('after');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(toast(page, 'Entry updated')).toBeVisible();

    const [entry] = await listEntries(e2e.users.manager.id);
    expect(entry?.description).toBe('after');
  });
});
