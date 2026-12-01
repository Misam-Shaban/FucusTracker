import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  Clock,
  Coffee,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  Monitor,
  Settings,
  Timer,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';

import type { Role } from '@/lib/db/schema';

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Roles that may see this link. Omitted = everyone. (03-roles-permissions.md) */
  roles?: readonly Role[];
};

export type NavGroup = {
  title?: string;
  items: NavItem[];
};

const MANAGERS: readonly Role[] = ['admin', 'manager'];
const ADMINS: readonly Role[] = ['admin'];

/** Full nav tree. Use `getNavGroups(role)` to render — never this list directly. */
export const NAV_GROUPS: NavGroup[] = [
  { items: [{ title: 'Dashboard', href: '/', icon: LayoutDashboard }] },
  {
    title: 'Track',
    items: [
      { title: 'TimeSheet', href: '/track/timesheet', icon: Timer },
      { title: 'Projects', href: '/track/projects', icon: FolderKanban },
    ],
  },
  {
    title: 'Reports',
    items: [
      { title: 'Time', href: '/reports/time', icon: BarChart3 },
      { title: 'Computer Activities', href: '/reports/computer-activities', icon: Monitor },
    ],
  },
  {
    title: 'Attendance',
    items: [
      { title: 'Calendar', href: '/attendance', icon: CalendarDays },
      { title: 'Time Clock', href: '/attendance/time-clock', icon: Clock },
      { title: 'Away Time', href: '/attendance/away-time', icon: Coffee },
    ],
  },
  {
    title: 'Team',
    items: [
      { title: 'Users', href: '/team/users', icon: Users, roles: MANAGERS },
      { title: 'TimeSheet Approvals', href: '/team/timesheet-approvals', icon: CheckSquare, roles: MANAGERS },
    ],
  },
  {
    title: 'Settings',
    items: [
      { title: 'Organization', href: '/settings/org', icon: Settings, roles: ADMINS },
      { title: 'Profile', href: '/settings/profile', icon: UserCog },
      { title: 'Desktop Agent', href: '/settings/desktop-agent', icon: KeyRound },
    ],
  },
];

/**
 * Nav visible to `role`: hides links the role can't use and drops groups left
 * empty (e.g. "Team" for employees). UI convenience only — pages and APIs
 * still enforce access server-side.
 */
export function getNavGroups(role: Role): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || item.roles.includes(role)),
  })).filter((group) => group.items.length > 0);
}

/** `/` matches exactly; everything else matches by segment prefix. */
export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/attendance') return pathname === '/attendance';
  return pathname === href || pathname.startsWith(`${href}/`);
}
