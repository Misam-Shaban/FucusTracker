import { describe, expect, it } from 'vitest';

import { NAV_GROUPS, getNavGroups, isNavItemActive } from './nav-items';

const hrefs = (role: Parameters<typeof getNavGroups>[0]) =>
  getNavGroups(role).flatMap((g) => g.items.map((i) => i.href));
const groupTitles = (role: Parameters<typeof getNavGroups>[0]) => getNavGroups(role).map((g) => g.title);

describe('getNavGroups (role-based sidebar)', () => {
  it('admins see every link', () => {
    expect(hrefs('admin')).toEqual(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href)));
  });

  it('managers see Team but not Settings → Organization', () => {
    const links = hrefs('manager');
    expect(links).toContain('/team/users');
    expect(links).toContain('/team/timesheet-approvals');
    expect(links).not.toContain('/settings/org');
    expect(links).toContain('/settings/profile');
  });

  it('employees see no Team links or org settings, and the empty Team group is dropped', () => {
    const links = hrefs('employee');
    expect(links).not.toContain('/team/users');
    expect(links).not.toContain('/team/timesheet-approvals');
    expect(links).not.toContain('/settings/org');
    expect(groupTitles('employee')).not.toContain('Team');
    expect(links).toEqual(
      expect.arrayContaining(['/', '/track/timesheet', '/reports/time', '/attendance', '/settings/profile', '/settings/desktop-agent']),
    );
  });

  it('never returns empty groups', () => {
    for (const role of ['admin', 'manager', 'employee'] as const) {
      expect(getNavGroups(role).every((g) => g.items.length > 0)).toBe(true);
    }
  });
});

describe('isNavItemActive', () => {
  it('matches dashboard and attendance calendar exactly', () => {
    expect(isNavItemActive('/', '/')).toBe(true);
    expect(isNavItemActive('/track/timesheet', '/')).toBe(false);
    expect(isNavItemActive('/attendance/time-clock', '/attendance')).toBe(false);
  });
  it('matches nested routes by segment prefix', () => {
    expect(isNavItemActive('/team/users/u_1', '/team/users')).toBe(true);
    expect(isNavItemActive('/team/users-archive', '/team/users')).toBe(false);
  });
});
