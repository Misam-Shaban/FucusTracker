import type { Page } from '@playwright/test';

import {
  deleteE2ETestProjects,
  E2E_PROJECT_PREFIX,
  insertProject,
  listNotifications,
  listProjectMembers,
  listProjectsByName,
} from './support/db';
import { asRole, closeDb, expect, resetE2EData, test } from './support/fixtures';

/**
 * Projects — test-cases.csv PR-01 … PR-05.
 * Every project created here is named `E2E PR …` and removed after each test
 * (the setup projects "E2E Project" / "E2E Archived Project" are untouched).
 * Codes use an `E2E` prefix so they never collide with real project codes.
 */

test.afterAll(closeDb);
test.beforeEach(async ({ e2e }) => {
  await resetE2EData(e2e);
  await deleteE2ETestProjects(e2e.orgId);
});
test.afterEach(async ({ e2e }) => {
  await deleteE2ETestProjects(e2e.orgId);
});

// ─── helpers ────────────────────────────────────────────────────────────────

async function openProjects(page: Page) {
  await page.goto('/track/projects');
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
}

async function openNewProject(page: Page) {
  await page.getByRole('button', { name: 'New project' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await expect(dialog).toBeVisible();
  return dialog;
}

const toast = (page: Page, text: string | RegExp) =>
  page.locator('[data-sonner-toast]').filter({ hasText: text });

// ─── Admin ──────────────────────────────────────────────────────────────────

test.describe('admin', () => {
  test.use(asRole('admin'));

  test('PR-01: create "Mobile App" with code, color and members; creator is lead', async ({ page, e2e }) => {
    const name = `${E2E_PROJECT_PREFIX}Mobile App`;
    await openProjects(page);
    const dialog = await openNewProject(page);
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByLabel('Code').fill('E2EMOB');
    await dialog.getByLabel('Color').fill('#ff5500');
    await dialog.getByRole('checkbox', { name: /E2E Manager/ }).check();
    await dialog.getByRole('checkbox', { name: /E2E Employee/ }).check();
    await dialog.getByRole('button', { name: 'Create project' }).click();

    await expect(toast(page, 'Project created')).toBeVisible();
    await expect(page).toHaveURL(/\/track\/projects\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
    await expect(page.getByText('3 active members')).toBeVisible();

    const [project] = await listProjectsByName(e2e.orgId, name);
    expect(project?.code).toBe('E2EMOB');
    const members = await listProjectMembers(project!.id);
    expect(members).toHaveLength(3);
    expect(members).toContainEqual({ user_id: e2e.users.admin.id, role_in_project: 'lead' });
    expect(members).toContainEqual({ user_id: e2e.users.manager.id, role_in_project: 'member' });
    expect(members).toContainEqual({ user_id: e2e.users.employee.id, role_in_project: 'member' });
    // Added members are notified (docs/modules/notifications.md: project_member_added).
    expect(await listNotifications(e2e.users.employee.id)).toContainEqual({
      type: 'project_member_added',
      link: `/track/projects/${project!.id}`,
    });
  });

  test('PR-04: a duplicate project code is rejected', async ({ page, e2e }) => {
    await insertProject(e2e.orgId, e2e.users.admin.id, `${E2E_PROJECT_PREFIX}Existing`, 'E2EDUP');
    const name = `${E2E_PROJECT_PREFIX}Duplicate Code`;

    await openProjects(page);
    const dialog = await openNewProject(page);
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByLabel('Code').fill('E2EDUP');
    await dialog.getByRole('button', { name: 'Create project' }).click();

    await expect(toast(page, 'Project code "E2EDUP" is already in use')).toBeVisible();
    await expect(dialog).toBeVisible();
    expect(await listProjectsByName(e2e.orgId, name)).toHaveLength(0);
  });

  test('PR-05: a duplicate name with a different code is allowed', async ({ page, e2e }) => {
    const name = `${E2E_PROJECT_PREFIX}Same Name`;
    await insertProject(e2e.orgId, e2e.users.admin.id, name, 'E2ESN1');

    await openProjects(page);
    const dialog = await openNewProject(page);
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByLabel('Code').fill('E2ESN2');
    await dialog.getByRole('button', { name: 'Create project' }).click();

    await expect(toast(page, 'Project created')).toBeVisible();
    const rows = await listProjectsByName(e2e.orgId, name);
    expect(rows.map((r) => r.code).sort()).toEqual(['E2ESN1', 'E2ESN2']);
  });
});

// ─── Manager ────────────────────────────────────────────────────────────────

test.describe('manager', () => {
  test.use(asRole('manager'));

  test('PR-02: a manager can create a project and is added as lead', async ({ page, e2e }) => {
    const name = `${E2E_PROJECT_PREFIX}Manager Project`;
    await openProjects(page);
    const dialog = await openNewProject(page);
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByLabel('Code').fill('E2EMGR');
    await dialog.getByRole('button', { name: 'Create project' }).click();

    await expect(toast(page, 'Project created')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
    const [project] = await listProjectsByName(e2e.orgId, name);
    expect(await listProjectMembers(project!.id)).toEqual([
      { user_id: e2e.users.manager.id, role_in_project: 'lead' },
    ]);
  });
});

// ─── Employee ───────────────────────────────────────────────────────────────

test.describe('employee', () => {
  test.use(asRole('employee'));

  test('PR-03: an employee has no "New project" button and cannot create via the API', async ({
    page,
    e2e,
  }) => {
    await openProjects(page);
    await expect(page.getByRole('button', { name: 'New project' })).toHaveCount(0);

    // Projects are created through a Server Action (403 for employees); there is
    // no POST /api/projects route, so the request is refused (405) either way.
    const name = `${E2E_PROJECT_PREFIX}Employee Attempt`;
    const res = await page.request.post('/api/projects', { data: { name, code: 'E2EEMP' } });
    expect(res.ok()).toBe(false);
    expect([403, 405]).toContain(res.status());
    expect(await listProjectsByName(e2e.orgId, name)).toHaveLength(0);
  });
});
