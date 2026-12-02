import type { Locator, Page } from '@playwright/test';

import {
  findPendingInvitation,
  freeOrgSeats,
  inviteEmail,
  QUOTA_MESSAGE,
  revokeE2EInvitations,
} from './support/clerk';
import { asRole, closeDb, expect, test } from './support/fixtures';
import { TEST_USERS } from './support/users';

/**
 * Team → Users — test-cases.csv US-01 … US-05.
 *
 * Invitations are real Clerk (dev instance) invitations to `+clerk_test`
 * addresses; every test revokes them afterwards. Accepting an invitation needs
 * the Clerk webhook to reach this server, which a local test run can't receive,
 * so "after accept → user appears + user_joined" (US-01) is not covered here;
 * the webhook's notification recipients are covered by the notifications fix.
 * Invites go through a Server Action (no POST /api/users), so US-03's "403" is
 * checked as the role picker being locked to Employee.
 */

test.afterAll(closeDb);
test.afterEach(async ({ e2e }) => {
  await revokeE2EInvitations(e2e.orgId, e2e.users.admin.id);
});

// ─── helpers ────────────────────────────────────────────────────────────────

async function openInvite(page: Page): Promise<Locator> {
  await page.goto('/team/users');
  await page.getByRole('button', { name: 'Invite user' }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite user' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function fillInvite(dialog: Locator, email: string, fullName = 'E2E Invitee') {
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Full name').fill(fullName);
}

const send = (dialog: Locator) => dialog.getByRole('button', { name: 'Send invite' }).click();

/**
 * The Clerk dev plan caps members + pending invitations (5 here). When the org
 * is full, a new invite must fail with a clear message instead of a 500; the
 * success path is only checkable when a seat is free. Recorded as an annotation.
 */
async function hasFreeSeat(orgId: string): Promise<boolean> {
  const free = (await freeOrgSeats(orgId)) > 0;
  if (!free) {
    test.info().annotations.push({
      type: 'clerk-quota',
      description: 'Org is at its Clerk membership limit: checked the quota message, not the invitation',
    });
  }
  return free;
}

async function expectQuotaRefusal(page: Page, dialog: Locator, orgId: string, email: string) {
  await expect(toast(page, QUOTA_MESSAGE)).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(await findPendingInvitation(orgId, email)).toBeNull();
}
const toast = (page: Page, text: string | RegExp) =>
  page.locator('[data-sonner-toast]').filter({ hasText: text });

// ─── Admin ──────────────────────────────────────────────────────────────────

test.describe('admin', () => {
  test.use(asRole('admin'));

  test('US-01: invite an employee with a manager and department sends a Clerk invitation', async ({
    page,
    e2e,
  }) => {
    const email = inviteEmail('us01');
    const dialog = await openInvite(page);
    await fillInvite(dialog, email);
    await dialog.getByRole('combobox', { name: 'Manager' }).click();
    await page.getByRole('option', { name: 'E2E Manager' }).click();
    await dialog.getByLabel('Department').fill('QA');
    const free = await hasFreeSeat(e2e.orgId);
    await send(dialog);
    if (!free) return expectQuotaRefusal(page, dialog, e2e.orgId, email);

    await expect(toast(page, `Invitation sent to ${email}`)).toBeVisible();
    await expect(dialog).toBeHidden();
    const inv = await findPendingInvitation(e2e.orgId, email);
    expect(inv).not.toBeNull();
    expect(inv!.publicMetadata).toMatchObject({
      role: 'employee',
      managerId: e2e.users.manager.id,
      department: 'QA',
      fullName: 'E2E Invitee',
    });
  });

  test('US-04: inviting an existing member or an already-invited email is refused', async ({ page, e2e }) => {
    // Existing member.
    let dialog = await openInvite(page);
    await fillInvite(dialog, TEST_USERS.employee.email);
    await send(dialog);
    await expect(toast(page, 'This email is already invited or a member')).toBeVisible();
    await expect(dialog).toBeVisible();

    // Pending invitation (needs a free seat to create the first invite).
    const email = inviteEmail('us04');
    await dialog.getByLabel('Email').fill(email);
    const free = await hasFreeSeat(e2e.orgId);
    await send(dialog);
    if (!free) return expectQuotaRefusal(page, dialog, e2e.orgId, email);
    await expect(toast(page, `Invitation sent to ${email}`)).toBeVisible();
    dialog = await openInvite(page);
    await fillInvite(dialog, email);
    await send(dialog);
    await expect(toast(page, 'This email is already invited or a member')).toBeVisible();
    expect(await findPendingInvitation(e2e.orgId, email)).not.toBeNull();
  });

  test('US-05: invalid email and out-of-range capacity (0, 81) show validation errors', async ({ page, e2e }) => {
    const dialog = await openInvite(page);
    await fillInvite(dialog, 'not-an-email');
    await send(dialog);
    await expect(dialog.getByText(/invalid email/i)).toBeVisible();

    const email = inviteEmail('us05');
    await dialog.getByLabel('Email').fill(email);
    const capacity = dialog.getByLabel('Weekly capacity (h)');
    await capacity.fill('0');
    await send(dialog);
    await expect(dialog.getByText(/expected number to be >=1/)).toBeVisible();
    await capacity.fill('81');
    await send(dialog);
    await expect(dialog.getByText(/expected number to be <=80/)).toBeVisible();

    await expect(dialog).toBeVisible();
    expect(await findPendingInvitation(e2e.orgId, email)).toBeNull();
  });
});

// ─── Manager ────────────────────────────────────────────────────────────────

test.describe('manager', () => {
  test.use(asRole('manager'));

  test('US-02: a manager can invite an employee (who reports to them)', async ({ page, e2e }) => {
    const email = inviteEmail('us02');
    const dialog = await openInvite(page);
    await fillInvite(dialog, email);
    const free = await hasFreeSeat(e2e.orgId);
    await send(dialog);
    // Before the fix Clerk refused the manager as inviter ("Something went wrong"),
    // so even a full org proves the invite now gets past that check.
    if (!free) return expectQuotaRefusal(page, dialog, e2e.orgId, email);

    await expect(toast(page, `Invitation sent to ${email}`)).toBeVisible();
    const inv = await findPendingInvitation(e2e.orgId, email);
    expect(inv!.publicMetadata).toMatchObject({ role: 'employee', managerId: e2e.users.manager.id });
  });

  test('US-03: a manager cannot pick the admin or manager role', async ({ page }) => {
    const dialog = await openInvite(page);
    const role = dialog.getByRole('combobox', { name: 'Role' });
    await expect(role).toBeDisabled();
    await expect(role).toHaveText('Employee');
  });
});
