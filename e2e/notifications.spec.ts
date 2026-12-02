import type { Page } from '@playwright/test';

import { countUnread, insertNotification, isNotificationRead } from './support/db';
import type { E2EState } from './support/env';
import { asRole, closeDb, expect, lastWeekStart, resetE2EData, test } from './support/fixtures';

/** Notifications (header bell) — test-cases.csv NT-01 … NT-04. */

test.afterAll(closeDb);
test.beforeEach(async ({ e2e }) => {
  await resetE2EData(e2e);
});
test.use(asRole('employee'));

// ─── helpers ────────────────────────────────────────────────────────────────

const bell = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Notifications/ });

async function openHome(page: Page) {
  await page.goto('/');
  await expect(bell(page)).toBeVisible();
}

function notify(e2e: E2EState, title: string, extra: { link?: string; createdAt?: Date } = {}) {
  return insertNotification({
    orgId: e2e.orgId,
    recipientId: e2e.users.employee.id,
    type: 'timesheet_approved',
    title,
    link: extra.link ?? `/track/timesheet?week=${lastWeekStart()}`,
    createdAt: extra.createdAt,
  });
}

// ─── Tests ──────────────────────────────────────────────────────────────────

test('NT-01: a new notification shows up on the bell badge within 30s', async ({ page, e2e }) => {
  await openHome(page);
  await expect(bell(page)).toHaveAccessibleName('Notifications');

  await notify(e2e, 'E2E NT-01 arrived');
  // Badge polls every 30s (no reload, no focus change).
  await expect(bell(page)).toHaveAccessibleName('Notifications (1 unread)', { timeout: 40_000 });
  await expect(bell(page)).toContainText('1');
});

test('NT-02: the dropdown lists the last 10, with "Mark all as read" and "View all"', async ({ page, e2e }) => {
  const base = Date.now() - 60 * 60_000;
  for (let i = 1; i <= 12; i++) {
    await notify(e2e, `E2E note ${String(i).padStart(2, '0')}`, { createdAt: new Date(base + i * 60_000) });
  }
  await openHome(page);
  await bell(page).click();

  const menu = page.getByRole('menu');
  const items = menu.getByRole('menuitem').filter({ hasText: /^E2E note/ });
  await expect(items).toHaveCount(10);
  await expect(items.first()).toContainText('E2E note 12'); // newest first
  await expect(menu).not.toContainText('E2E note 02');
  await expect(menu.getByRole('button', { name: 'Mark all as read' })).toBeEnabled();
  await expect(menu.getByRole('menuitem', { name: 'View all' })).toHaveAttribute('href', '/notifications');
});

test('NT-03: clicking a notification marks it read, opens its link and drops the badge', async ({
  page,
  e2e,
}) => {
  const week = lastWeekStart();
  const id = await notify(e2e, 'E2E NT-03 open me', { link: `/track/timesheet?week=${week}` });
  await openHome(page);
  await expect(bell(page)).toHaveAccessibleName('Notifications (1 unread)');

  await bell(page).click();
  await page.getByRole('menuitem').filter({ hasText: 'E2E NT-03 open me' }).click();

  await expect(page).toHaveURL(new RegExp(`/track/timesheet\\?week=${week}$`));
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  await expect.poll(() => isNotificationRead(id)).toBe(true);
});

test('NT-04: "Mark all as read" clears the badge', async ({ page, e2e }) => {
  for (const n of [1, 2, 3]) await notify(e2e, `E2E NT-04 #${n}`);
  await openHome(page);
  await expect(bell(page)).toHaveAccessibleName('Notifications (3 unread)');

  await bell(page).click();
  const menu = page.getByRole('menu');
  await menu.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(menu.getByRole('button', { name: 'Mark all as read' })).toBeDisabled(); // nothing unread
  // The menu stays open (and hides the rest of the page from assistive tech) until closed.
  await page.keyboard.press('Escape');

  await expect(bell(page)).toHaveAccessibleName('Notifications');
  await expect.poll(() => countUnread(e2e.users.employee.id)).toBe(0);
});
