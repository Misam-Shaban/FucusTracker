import type { Page } from '@playwright/test';
import { format, parseISO } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

import {
  deleteAttendance,
  deleteE2EHolidays,
  getAttendance,
  getOrgHours,
  holidayExistsOn,
  insertAttendance,
  insertAwayEntry,
  insertHoliday,
  restoreUserSettings,
  setUserClock,
  TZ,
  type OrgHours,
} from './support/db';
import { addDaysKey, asRole, closeDb, expect, resetE2EData, test, todayKey } from './support/fixtures';
import { readState, type E2EState } from './support/env';

/**
 * Attendance — test-cases.csv AT-01 … AT-10, AT-16, AT-18 (clock in/out + calendar).
 * Not covered here yet: AT-11/12 (away entries), AT-13/14 (corrections),
 * AT-15 (holiday UI) and AT-17 (finalize-day, which is org-wide).
 *
 * Clock-in status depends on "now" vs. office start + grace in the user's
 * timezone. Instead of waiting for a time of day (or changing the shared org's
 * office hours), each clock test gives the e2e user a fixed-offset `Etc/GMT±N`
 * zone in which *now* is a chosen local time. Settings are restored afterwards.
 */

const CLOCK = '/attendance/time-clock';
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

test.afterAll(closeDb);
test.beforeEach(async ({ e2e }) => {
  await resetE2EData(e2e);
  await restoreUserSettings(Object.values(e2e.users).map((u) => u.id));
});
test.afterEach(async ({ e2e }) => {
  await restoreUserSettings(Object.values(e2e.users).map((u) => u.id));
  await deleteE2EHolidays(e2e.orgId);
});

// ─── helpers ────────────────────────────────────────────────────────────────

/** A fixed-offset zone where the current local time is within ±30 min of `minutes`. */
function zoneWhereNowIs(minutes: number, now = new Date()): string {
  const utc = now.getUTCHours() * 60 + now.getUTCMinutes();
  let offset = Math.round((minutes - utc) / 60);
  while (offset > 14) offset -= 24;
  while (offset < -12) offset += 24;
  if (offset === 0) return 'Etc/UTC';
  // POSIX sign is inverted: Etc/GMT-5 is UTC+5.
  return offset > 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`;
}

const localDate = (tz: string, at = new Date()) => formatInTimeZone(at, tz, 'yyyy-MM-dd');
const localTime = (tz: string, at: Date) => formatInTimeZone(at, tz, 'hh:mm a');
const weekdayOf = (date: string) => parseISO(`${date}T12:00:00Z`).getUTCDay();

/** Employee in a zone where it is `minutes` local time now, every day a working day. */
async function employeeAt(e2e: E2EState, minutes: number, workingDays = ALL_DAYS): Promise<string> {
  const tz = zoneWhereNowIs(minutes);
  await setUserClock(e2e.users.employee.id, { timezone: tz, workingDays });
  return tz;
}

async function openClock(page: Page) {
  await page.goto(CLOCK);
  await expect(page.getByRole('button', { name: /Clock (In|Out)/ })).toBeVisible();
}

const clockIn = (page: Page) => page.getByRole('button', { name: 'Clock In' });
const clockOut = (page: Page) => page.getByRole('button', { name: 'Clock Out' });
const toast = (page: Page, text: string | RegExp) =>
  page.locator('[data-sonner-toast]').filter({ hasText: text });

let hours: OrgHours;
test.beforeAll(async () => {
  hours = await getOrgHours(readState().orgId);
});

// ─── Clock in / out ─────────────────────────────────────────────────────────

test.describe('employee: time clock', () => {
  test.use(asRole('employee'));

  test('AT-01: clocking in before office start + grace is "present", shown in the user’s timezone', async ({
    page,
    e2e,
  }) => {
    const tz = await employeeAt(e2e, hours.officeStart - 180);
    await openClock(page);
    await expect(page.getByText(tz)).toHaveCount(0); // the zone is applied but never printed
    await clockIn(page).click();

    await expect(toast(page, 'Clocked in. Have a good day!')).toBeVisible();
    await expect(clockOut(page)).toBeVisible();
    const rec = await getAttendance(e2e.users.employee.id, localDate(tz));
    expect(rec).toMatchObject({ status: 'present', late_minutes: 0 });
    // "Today" card shows the clock-in time in the user's zone, not the browser's.
    const shown = localTime(tz, rec!.clock_in_at!);
    await expect(page.getByText(shown, { exact: true }).first()).toBeVisible();
  });

  test('AT-02: clocking in after office start + grace is "late" with late minutes', async ({ page, e2e }) => {
    const tz = await employeeAt(e2e, hours.officeStart + 180);
    await openClock(page);
    await clockIn(page).click();

    await expect(toast(page, /Clocked in — \d+ min late/)).toBeVisible();
    const rec = await getAttendance(e2e.users.employee.id, localDate(tz));
    expect(rec?.status).toBe('late');
    // ~3h late (the zone puts "now" within ±30 min of the target).
    expect(rec!.late_minutes).toBeGreaterThan(hours.grace);
    expect(rec!.late_minutes).toBeGreaterThanOrEqual(150);
    expect(rec!.late_minutes).toBeLessThanOrEqual(210);
    await expect(page.getByText(`${rec!.late_minutes} min after office start`)).toBeVisible();
  });

  test('AT-03: clocking in twice (second tab) is refused with "Already clocked in"', async ({ page, e2e }) => {
    const tz = await employeeAt(e2e, hours.officeStart - 180);
    const tab2 = await page.context().newPage();
    await openClock(page);
    await openClock(tab2);

    await clockIn(page).click();
    await expect(toast(page, 'Clocked in')).toBeVisible();
    await clockIn(tab2).click();
    await expect(toast(tab2, 'Already clocked in')).toBeVisible();
    expect((await getAttendance(e2e.users.employee.id, localDate(tz)))?.status).toBe('present');
    await tab2.close();
  });

  test('AT-04: clocking out without clocking in is refused with "Clock in first"', async ({ page, e2e }) => {
    const tz = await employeeAt(e2e, hours.officeStart + 60);
    const date = localDate(tz);
    // Page loads in the clocked-in state; the record then disappears server-side.
    await insertAttendance({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      date,
      clockInAt: new Date(Date.now() - 30 * 60_000),
      status: 'present',
    });
    await openClock(page);
    await expect(clockOut(page)).toBeVisible();
    await deleteAttendance(e2e.users.employee.id, date);

    await clockOut(page).click();
    await expect(toast(page, 'Clock in first')).toBeVisible();
  });

  test('AT-05: clocking out twice (second tab) is refused', async ({ page, e2e }) => {
    const tz = await employeeAt(e2e, hours.officeStart + 60);
    await insertAttendance({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      date: localDate(tz),
      clockInAt: new Date(Date.now() - 30 * 60_000),
      status: 'present',
    });
    const tab2 = await page.context().newPage();
    await openClock(page);
    await openClock(tab2);

    await clockOut(page).click();
    await expect(toast(page, /Clocked out — /)).toBeVisible();
    await clockOut(tab2).click();
    await expect(toast(tab2, 'Already clocked out')).toBeVisible();
    await tab2.close();
  });

  test('AT-06: a shift spanning the lunch window has lunch deducted from worked time', async ({
    page,
    e2e,
  }) => {
    const lunch = (hours.lunchEnd - hours.lunchStart) * 60;
    // Local now ≈ 2h after lunch ends; clocked in 6h ago (well before lunch starts).
    const tz = await employeeAt(e2e, hours.lunchEnd + 120);
    await insertAttendance({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      date: localDate(tz),
      clockInAt: new Date(Date.now() - 6 * 3600_000),
      status: 'present',
    });
    await openClock(page);
    await clockOut(page).click();
    await expect(toast(page, /Clocked out — /)).toBeVisible();

    const rec = await getAttendance(e2e.users.employee.id, localDate(tz));
    const expected = 6 * 3600 - lunch;
    expect(rec!.total_worked_seconds).toBeGreaterThanOrEqual(expected);
    expect(rec!.total_worked_seconds).toBeLessThan(expected + 120);
    expect(rec!.status).toBe('present');
  });

  test('AT-07: working less than half the expected hours ends as "half_day"', async ({ page, e2e }) => {
    // Local now ≈ office start + 2h; clocked in 1h ago (no lunch overlap).
    const tz = await employeeAt(e2e, hours.officeStart + 120);
    await insertAttendance({
      orgId: e2e.orgId,
      userId: e2e.users.employee.id,
      date: localDate(tz),
      clockInAt: new Date(Date.now() - 3600_000),
      status: 'present',
    });
    await openClock(page);
    await clockOut(page).click();
    await expect(toast(page, /Clocked out — 1h 0m worked/)).toBeVisible();
    expect((await getAttendance(e2e.users.employee.id, localDate(tz)))?.status).toBe('half_day');
  });

  test('AT-18: clocking in on a non-working day is allowed and always "present"', async ({ page, e2e }) => {
    // Late hour, but today is not one of the user's working days.
    const tz = zoneWhereNowIs(hours.officeStart + 180);
    const today = localDate(tz);
    await setUserClock(e2e.users.employee.id, {
      timezone: tz,
      workingDays: ALL_DAYS.filter((d) => d !== weekdayOf(today)),
    });

    await openClock(page);
    await expect(page.getByText('Non-working day — clocking in is optional')).toBeVisible();
    await clockIn(page).click();
    await expect(toast(page, 'Clocked in. Have a good day!')).toBeVisible();
    expect(await getAttendance(e2e.users.employee.id, today)).toMatchObject({
      status: 'present',
      late_minutes: 0,
    });
  });
});

// ─── Calendar ───────────────────────────────────────────────────────────────

/** Previous month (user-local) with: present, late, absent, weekend and holiday days. */
async function seedPreviousMonth(e2e: E2EState) {
  const today = todayKey();
  const first = `${today.slice(0, 7)}-01`;
  const prevFirst = `${addDaysKey(first, -1).slice(0, 7)}-01`;
  const month = prevFirst.slice(0, 7);
  const days: string[] = [];
  for (let d = prevFirst; d.startsWith(month); d = addDaysKey(d, 1)) days.push(d);
  const weekdays = days.filter((d) => ![0, 6].includes(weekdayOf(d)));
  const weekend = days.find((d) => weekdayOf(d) === 6)!;

  // Holidays are org-wide: use the first weekday that has none (removed in afterEach).
  const free: string[] = [];
  for (const d of weekdays) if (!(await holidayExistsOn(e2e.orgId, d))) free.push(d);
  const [present, late, holiday, absent] = free;
  if (!present || !late || !holiday || !absent) throw new Error('Not enough free weekdays');

  // Days before joined_at get no status — make the employee an old hand.
  await setUserClock(e2e.users.employee.id, { joinedAt: new Date('2020-01-01T00:00:00Z') });
  const at = (date: string, hhmm: string) => fromZonedTime(`${date}T${hhmm}:00`, TZ);
  await insertAttendance({
    orgId: e2e.orgId,
    userId: e2e.users.employee.id,
    date: present,
    clockInAt: at(present, '09:00'),
    clockOutAt: at(present, '18:00'),
    status: 'present',
    workedSeconds: 8 * 3600,
  });
  await insertAttendance({
    orgId: e2e.orgId,
    userId: e2e.users.employee.id,
    date: late,
    clockInAt: at(late, '10:00'),
    clockOutAt: at(late, '18:00'),
    status: 'late',
    lateMinutes: 60,
    workedSeconds: 7 * 3600,
  });
  await insertAwayEntry({
    orgId: e2e.orgId,
    userId: e2e.users.employee.id,
    date: present,
    start: '14:00',
    end: '14:30',
    reason: 'meeting',
  });
  await insertHoliday(e2e.orgId, holiday, 'E2E Holiday');
  return { month, present, late, holiday, absent, weekend };
}

/** A calendar day cell; its accessible name starts with "Mon, Nov 2 · <Status>". */
const dayCell = (page: Page, date: string, status: string) =>
  page.getByRole('button', {
    name: new RegExp(`^${format(parseISO(date), 'EEE, MMM d')} · ${status}`),
  });

test.describe('employee: calendar', () => {
  test.use(asRole('employee'));

  test('AT-08: month view colours present / late / absent / weekend / holiday days', async ({ page, e2e }) => {
    const d = await seedPreviousMonth(e2e);
    await page.goto(`/attendance?month=${d.month}`);

    await expect(dayCell(page, d.present, 'Present')).toHaveClass(/bg-emerald-50/);
    await expect(dayCell(page, d.late, 'Late')).toHaveClass(/bg-amber-50/);
    await expect(dayCell(page, d.absent, 'Absent')).toHaveClass(/bg-red-50/);
    await expect(dayCell(page, d.weekend, 'Weekend')).toHaveClass(/bg-muted\/60/);
    await expect(dayCell(page, d.holiday, 'Holiday · E2E Holiday')).toHaveClass(/bg-sky-50/);
    await expect(dayCell(page, d.present, 'Present')).toContainText('09:00 AM–06:00 PM');
  });

  test('AT-09: clicking a day opens a drawer with clock times, worked hours and away time', async ({
    page,
    e2e,
  }) => {
    const d = await seedPreviousMonth(e2e);
    await page.goto(`/attendance?month=${d.month}`);
    await dayCell(page, d.present, 'Present').click();

    const drawer = page.getByRole('dialog', { name: format(parseISO(d.present), 'EEEE, MMMM d, yyyy') });
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('09:00 AM');
    await expect(drawer).toContainText('06:00 PM');
    await expect(drawer.getByText('Worked (net of lunch)')).toBeVisible();
    await expect(drawer).toContainText('8h 0m');
    await expect(drawer.getByRole('heading', { name: 'Away time' })).toBeVisible();
    await expect(drawer).toContainText('02:00 PM');
  });

  test('AT-16: POST /api/attendance/holidays as an employee is 403', async ({ page }) => {
    await page.goto('/attendance'); // fresh Clerk session cookie for the API call
    const res = await page.request.post('/api/attendance/holidays', {
      data: { name: 'E2E Forbidden', date: '2030-01-01' },
    });
    expect(res.status()).toBe(403);
  });
});

test.describe('manager: calendar', () => {
  test.use(asRole('manager'));

  test('AT-10: the team-member switcher only offers the manager’s direct reports', async ({ page }) => {
    await page.goto('/attendance');
    await page.getByRole('combobox', { name: 'Team member' }).click();

    const option = (name: string) => page.getByRole('option', { name, exact: true });
    await expect(option('Me')).toBeVisible();
    await expect(option('E2E Employee')).toBeVisible();
    await expect(option('E2E Admin')).toHaveCount(0);

    await option('E2E Employee').click();
    await expect(page.getByText(/Showing E2E Employee/)).toBeVisible();
  });
});
