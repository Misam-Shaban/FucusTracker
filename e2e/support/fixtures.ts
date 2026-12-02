import { setupClerkTestingToken } from '@clerk/testing/playwright';
import { test as base, expect, type Page } from '@playwright/test';
import { addDays, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';

import { closeDb, resetUserData, TZ } from './db';
import { readState, storageStatePath, type E2EState } from './env';
import type { TestRole } from './users';

// ─── Dates (user-local, Asia/Karachi — same as the e2e users' DB timezone) ──

export const todayKey = (): string => formatInTimeZone(new Date(), TZ, 'yyyy-MM-dd');
export const addDaysKey = (key: string, days: number): string =>
  formatInTimeZone(addDays(parseISO(`${key}T12:00:00Z`), days), 'UTC', 'yyyy-MM-dd');
/** Monday of the week containing `key`. */
export const weekStartOf = (key: string): string => {
  const dow = parseISO(`${key}T12:00:00Z`).getUTCDay(); // 0 = Sun
  return addDaysKey(key, -((dow + 6) % 7));
};
export const currentWeekStart = (): string => weekStartOf(todayKey());
/** A full past week: every day is <= today, so every grid cell is clickable. */
export const lastWeekStart = (): string => addDaysKey(currentWeekStart(), -7);

// ─── Fixtures ──────────────────────────────────────────────────────────────

type Fixtures = {
  e2e: E2EState;
  /** Open a fresh page signed in as another role (e.g. a manager in an employee test). */
  pageAs: (role: TestRole) => Promise<Page>;
};

export const test = base.extend<Fixtures>({
  e2e: async ({}, use) => {
    await use(readState());
  },
  // Every page gets the Clerk testing token (bypasses dev-instance bot protection).
  page: async ({ page }, use) => {
    await setupClerkTestingToken({ page });
    await use(page);
  },
  pageAs: async ({ browser }, use) => {
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use(async (role) => {
      const context = await browser.newContext({ storageState: storageStatePath(role) });
      contexts.push(context);
      const page = await context.newPage();
      await setupClerkTestingToken({ page });
      return page;
    });
    await Promise.all(contexts.map((c) => c.close()));
  },
});

export { expect };

/** Signed-in role for every test in the file / describe block. */
export const asRole = (role: TestRole) => ({ storageState: storageStatePath(role) });

/** Clean slate for the e2e users before each test that mutates data. */
export async function resetE2EData(state: E2EState): Promise<void> {
  await resetUserData(Object.values(state.users).map((u) => u.id));
}

export { closeDb };
