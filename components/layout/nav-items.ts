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

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
};

export type NavGroup = {
  title?: string;
  items: NavItem[];
};

// Role-based filtering is added once roles exist (Phase 1+), per 03-roles-permissions.md.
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
      { title: 'Users', href: '/team/users', icon: Users },
      { title: 'TimeSheet Approvals', href: '/team/timesheet-approvals', icon: CheckSquare },
    ],
  },
  {
    title: 'Settings',
    items: [
      { title: 'Organization', href: '/settings/org', icon: Settings },
      { title: 'Profile', href: '/settings/profile', icon: UserCog },
      { title: 'Desktop Agent', href: '/settings/desktop-agent', icon: KeyRound },
    ],
  },
];

/** `/` matches exactly; everything else matches by segment prefix. */
export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/attendance') return pathname === '/attendance';
  return pathname === href || pathname.startsWith(`${href}/`);
}
