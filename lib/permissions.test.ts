import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ForbiddenError } from './errors';

// In-memory org directory: userId → managerId (per org).
const directory: Record<string, Record<string, string | null>> = {};

vi.mock('@/lib/queries/users.queries', () => ({
  getUserManagerId: vi.fn(async (orgId: string, userId: string) => {
    const org = directory[orgId];
    return org && userId in org ? org[userId] : undefined;
  }),
}));

// lib/permissions re-exports lib/auth, which pulls in Clerk + db; not needed here.
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
  requireAuth: vi.fn(),
}));

const {
  canApproveTimesheet,
  canViewUser,
  hasRole,
  isDirectReport,
  requireRole,
} = await import('./permissions');

const ORG = 'org_a';
const OTHER_ORG = 'org_b';

const admin = { id: 'u_admin', organizationId: ORG, role: 'admin' } as const;
const manager = { id: 'u_mgr', organizationId: ORG, role: 'manager' } as const;
const otherManager = { id: 'u_mgr2', organizationId: ORG, role: 'manager' } as const;
const employee = { id: 'u_emp', organizationId: ORG, role: 'employee' } as const;

beforeEach(() => {
  for (const k of Object.keys(directory)) delete directory[k];
  directory[ORG] = {
    u_admin: null,
    u_mgr: null,
    u_mgr2: null,
    u_emp: 'u_mgr', // reports to manager
    u_emp2: 'u_mgr2', // reports to otherManager
  };
  directory[OTHER_ORG] = { u_foreign: 'u_mgr' }; // same manager id, different org
});

describe('requireRole / hasRole', () => {
  it('allows listed roles', () => {
    expect(() => requireRole(admin, ['admin'])).not.toThrow();
    expect(() => requireRole(manager, ['admin', 'manager'])).not.toThrow();
    expect(hasRole(employee, ['employee'])).toBe(true);
  });

  it('throws ForbiddenError for other roles', () => {
    expect(() => requireRole(employee, ['admin', 'manager'])).toThrow(ForbiddenError);
    expect(() => requireRole(manager, ['admin'])).toThrow(ForbiddenError);
    expect(hasRole(manager, [])).toBe(false);
  });
});

describe('isDirectReport', () => {
  it('true only for the direct manager', async () => {
    expect(await isDirectReport('u_mgr', 'u_emp', ORG)).toBe(true);
    expect(await isDirectReport('u_mgr2', 'u_emp', ORG)).toBe(false);
  });

  it('is scoped to the organization', async () => {
    expect(await isDirectReport('u_mgr', 'u_foreign', ORG)).toBe(false);
    expect(await isDirectReport('u_mgr', 'u_foreign', OTHER_ORG)).toBe(true);
  });

  it('a user is never their own direct report', async () => {
    expect(await isDirectReport('u_emp', 'u_emp', ORG)).toBe(false);
  });

  it('false for unknown users', async () => {
    expect(await isDirectReport('u_mgr', 'nobody', ORG)).toBe(false);
  });
});

describe('canViewUser', () => {
  it('everyone can view themselves', async () => {
    expect(await canViewUser(employee, 'u_emp')).toBe(true);
    expect(await canViewUser(manager, 'u_mgr')).toBe(true);
  });

  it('admin can view anyone in the org, but not other orgs', async () => {
    expect(await canViewUser(admin, 'u_emp')).toBe(true);
    expect(await canViewUser(admin, 'u_mgr2')).toBe(true);
    expect(await canViewUser(admin, 'u_foreign')).toBe(false);
  });

  it('manager can view direct reports only', async () => {
    expect(await canViewUser(manager, 'u_emp')).toBe(true);
    expect(await canViewUser(manager, 'u_emp2')).toBe(false);
    expect(await canViewUser(manager, 'u_admin')).toBe(false);
    expect(await canViewUser(manager, 'u_foreign')).toBe(false);
  });

  it('employee cannot view others', async () => {
    expect(await canViewUser(employee, 'u_emp2')).toBe(false);
    expect(await canViewUser(employee, 'u_mgr')).toBe(false);
  });
});

describe('canApproveTimesheet', () => {
  it('only admins can approve their own timesheet', async () => {
    expect(await canApproveTimesheet(admin, 'u_admin')).toBe(true);
    expect(await canApproveTimesheet(manager, 'u_mgr')).toBe(false);
    expect(await canApproveTimesheet(employee, 'u_emp')).toBe(false);
  });

  it('admin can approve anyone in the org, not other orgs', async () => {
    expect(await canApproveTimesheet(admin, 'u_emp')).toBe(true);
    expect(await canApproveTimesheet(admin, 'u_mgr')).toBe(true);
    expect(await canApproveTimesheet(admin, 'u_foreign')).toBe(false);
  });

  it('manager can approve direct reports only', async () => {
    expect(await canApproveTimesheet(manager, 'u_emp')).toBe(true);
    expect(await canApproveTimesheet(manager, 'u_emp2')).toBe(false);
    expect(await canApproveTimesheet(otherManager, 'u_emp')).toBe(false);
    expect(await canApproveTimesheet(manager, 'u_admin')).toBe(false);
  });

  it('employee can never approve', async () => {
    expect(await canApproveTimesheet(employee, 'u_emp2')).toBe(false);
  });
});
