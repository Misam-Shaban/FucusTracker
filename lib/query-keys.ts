/**
 * TanStack Query keys — single source of truth (see 01-architecture.md §5).
 * Always build keys through `qk`, never inline arrays.
 */

/** Report filter shape. Tightened per report in Phase 7. */
export type Filters = Readonly<
  Record<string, string | number | boolean | null | undefined | readonly string[]>
>;

export const qk = {
  me: () => ['me'] as const,
  timesheet: (weekStart: string) => ['timesheet', weekStart] as const,
  timeEntries: (weekStart: string) => ['time-entries', weekStart] as const,
  activeTimer: () => ['active-timer'] as const,
  teamTimesheets: (weekStart: string) => ['team-timesheets', weekStart] as const,
  teamMemberTimesheet: (u: string, w: string) => ['team-timesheet', u, w] as const,
  teamMemberEntries: (u: string, w: string) => ['team-member-entries', u, w] as const,
  timesheetApprovals: {
    all: () => ['timesheet-approvals'] as const,
    list: (f: Filters) => ['timesheet-approvals', f] as const,
    history: (page: number) => ['timesheet-approvals', 'history', page] as const,
  },
  projects: () => ['projects'] as const,
  project: (id: string) => ['project', id] as const,
  reports: {
    timeSummary: (f: Filters) => ['reports-time-summary', f] as const,
    timeDetails: (f: Filters) => ['reports-time-details', f] as const,
    timeByDay: (f: Filters) => ['reports-time-by-day', f] as const,
    activitiesSummary: (f: Filters) => ['reports-act-summary', f] as const,
    sitesApps: (f: Filters) => ['reports-sites-apps', f] as const,
    categories: (f: Filters) => ['reports-categories', f] as const,
    screenshots: (f: Filters) => ['reports-screenshots', f] as const,
  },
  attendance: {
    /** `userId` '' = self. */
    calendar: (m: string, userId = '') => ['attendance-calendar', m, userId] as const,
    today: () => ['attendance-clock', 'today'] as const,
    timeClock: (d: string) => ['attendance-clock', d] as const,
    awayTime: (f: Filters) => ['attendance-away', f] as const,
    holidays: (year: number) => ['attendance-holidays', year] as const,
    /** Prefixes for invalidating everything attendance-related after a mutation. */
    prefixes: () =>
      [
        ['attendance-calendar'],
        ['attendance-clock'],
        ['attendance-away'],
        ['attendance-holidays'],
      ] as const,
  },
  users: () => ['users'] as const,
  user: (id: string) => ['user', id] as const,
  notifications: {
    /** Prefix: every notification list + the unread count. */
    all: () => ['notifications'] as const,
    count: () => ['notifications', 'count'] as const,
    lists: () => ['notifications', 'list'] as const,
    list: (f: Filters) => ['notifications', 'list', f] as const,
  },
  dashboard: {
    /** Prefix for invalidating every dashboard view after a mutation. */
    all: () => ['dashboard'] as const,
    employee: () => ['dashboard', 'employee'] as const,
    manager: () => ['dashboard', 'manager'] as const,
    admin: () => ['dashboard', 'admin'] as const,
  },
  settings: {
    org: () => ['settings-org'] as const,
    categories: () => ['settings-categories'] as const,
    agentKeys: () => ['agent-keys'] as const,
    agentDevices: () => ['agent-devices'] as const,
    agentRelease: () => ['agent-release'] as const,
  },
};
