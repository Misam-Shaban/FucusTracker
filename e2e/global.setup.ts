import { randomBytes } from 'node:crypto';

import { createClerkClient, type User as ClerkUser } from '@clerk/backend';
import { clerk } from '@clerk/testing/playwright';
import { expect, test as setup } from '@playwright/test';

import { closeDb, resetUserData, sql, TZ } from './support/db';
import { requireEnv, storageStatePath, writeState, type E2EState } from './support/env';
import { ROLES, TEST_USERS, type TestRole } from './support/users';

/**
 * Provisions the e2e fixtures (idempotent, safe to re-run):
 *  1. Three Clerk users with `+clerk_test` emails (no real mail is sent) in the
 *     single Clerk org, with a fresh random password each run.
 *  2. Their `users` rows with the right DB role (the app's source of truth):
 *     employee → reports to manager.
 *  3. Two e2e projects (one active with all three as members, one archived).
 *  4. A signed-in session per role, saved to e2e/.auth/<role>.json.
 */

const clerkApi = createClerkClient({ secretKey: requireEnv('CLERK_SECRET_KEY') });

async function resolveOrg() {
  const forced = process.env.E2E_ORG_ID ?? process.env.SEED_ORG_ID;
  if (forced) return clerkApi.organizations.getOrganization({ organizationId: forced });
  const { data } = await clerkApi.organizations.getOrganizationList({ limit: 10 });
  if (data.length !== 1) {
    throw new Error(`Expected exactly 1 Clerk org (found ${data.length}); set E2E_ORG_ID`);
  }
  return data[0]!;
}

async function upsertClerkUser(role: TestRole, password: string): Promise<ClerkUser> {
  const spec = TEST_USERS[role];
  const { data } = await clerkApi.users.getUserList({ emailAddress: [spec.email] });
  const existing = data[0];
  if (existing) {
    return clerkApi.users.updateUser(existing.id, { password, skipPasswordChecks: true });
  }
  return clerkApi.users.createUser({
    emailAddress: [spec.email],
    password,
    firstName: spec.firstName,
    lastName: spec.lastName,
    skipPasswordChecks: true,
  });
}

async function ensureMembership(orgId: string, userId: string, role: TestRole) {
  const clerkRole = role === 'admin' ? 'org:admin' : 'org:member';
  const { data } = await clerkApi.organizations.getOrganizationMembershipList({
    organizationId: orgId,
    userId: [userId],
  });
  if (data.length === 0) {
    await clerkApi.organizations.createOrganizationMembership({ organizationId: orgId, userId, role: clerkRole });
  }
}

async function upsertDbUser(orgId: string, id: string, role: TestRole, managerId: string | null) {
  const spec = TEST_USERS[role];
  // Same columns the webhook writes (lib/clerk-sync.ts upsertMember), plus a
  // forced role/manager/timezone so tests are deterministic.
  await sql()`
    insert into users (id, organization_id, email, full_name, role, manager_id, timezone,
                       weekly_capacity_hours, is_active)
    values (${id}, ${orgId}, ${spec.email}, ${`${spec.firstName} ${spec.lastName}`}, ${role},
            ${managerId}, ${TZ}, 40, true)
    on conflict (id) do update set
      organization_id = excluded.organization_id, email = excluded.email,
      full_name = excluded.full_name, role = excluded.role, manager_id = excluded.manager_id,
      timezone = excluded.timezone, weekly_capacity_hours = 40, is_active = true`;
}

async function upsertProject(
  orgId: string,
  createdBy: string,
  code: string,
  name: string,
  status: 'active' | 'archived',
  memberIds: string[],
): Promise<string> {
  const db = sql();
  const [row] = await db<{ id: string }[]>`
    insert into projects (organization_id, name, code, color, status, created_by)
    values (${orgId}, ${name}, ${code}, '#0ea5e9', ${status}, ${createdBy})
    on conflict (organization_id, code) do update set name = excluded.name, status = excluded.status
    returning id`;
  const projectId = row!.id;
  for (const userId of memberIds) {
    await db`
      insert into project_members (organization_id, project_id, user_id, role_in_project)
      values (${orgId}, ${projectId}, ${userId}, ${userId === createdBy ? 'lead' : 'member'})
      on conflict (project_id, user_id) do nothing`;
  }
  return projectId;
}

setup('provision e2e users, projects and sessions', async ({ browser }) => {
  const org = await resolveOrg();
  const password = `E2e-${randomBytes(12).toString('base64url')}`;

  const ids = {} as Record<TestRole, string>;
  for (const role of ROLES) {
    const user = await upsertClerkUser(role, password);
    await ensureMembership(org.id, user.id, role);
    ids[role] = user.id;
  }

  // Webhook-equivalent row, role and reporting line.
  await sql()`insert into organizations (id, name, slug) values (${org.id}, ${org.name}, ${org.slug})
              on conflict (id) do nothing`;
  await upsertDbUser(org.id, ids.admin, 'admin', null);
  await upsertDbUser(org.id, ids.manager, 'manager', null);
  await upsertDbUser(org.id, ids.employee, 'employee', ids.manager);

  const all = [ids.admin, ids.manager, ids.employee];
  const active = await upsertProject(org.id, ids.admin, 'E2E', 'E2E Project', 'active', all);
  const archived = await upsertProject(org.id, ids.admin, 'E2EARC', 'E2E Archived Project', 'archived', all);
  await resetUserData(all);

  const state: E2EState = {
    orgId: org.id,
    password,
    users: {
      admin: { id: ids.admin, email: TEST_USERS.admin.email },
      manager: { id: ids.manager, email: TEST_USERS.manager.email },
      employee: { id: ids.employee, email: TEST_USERS.employee.email },
    },
    projects: { active, archived },
  };
  writeState(state);

  // One saved session per role (ticket sign-in via the Backend API, then pick the org).
  for (const role of ROLES) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('/sign-in', { timeout: 120_000 });
    await clerk.signIn({ page, emailAddress: TEST_USERS[role].email });
    await page.evaluate((orgId) => window.Clerk.setActive({ organization: orgId }), org.id);
    await page.goto('/', { timeout: 120_000 });
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: 60_000 });
    await context.storageState({ path: storageStatePath(role) });
    await context.close();
  }

  await closeDb();
});
