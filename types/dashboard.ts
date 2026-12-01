import type { Role, TimesheetStatus } from '@/lib/db/schema';
import type { TodayAttendance } from '@/types/attendance';
import type { NotificationItem } from '@/types/notifications';
import type { ActiveTimer } from '@/types/timesheet';

/** Dashboard API shapes (modules/dashboard.md §3). Instants are ISO strings. */

export type DashboardUser = {
  fullName: string | null;
  email: string;
  role: Role;
  timezone: string;
};

/** The viewer's own clock state (greeting card status). */
export type MyClockStatus = {
  clockedIn: boolean;
  clockedOut: boolean;
  clockInAt: string | null;
};

export type RecentEntry = {
  id: string;
  projectName: string | null;
  projectColor: string | null;
  description: string;
  durationSeconds: number;
  entryDate: string;
};

export type NotificationsPreview = {
  items: NotificationItem[];
  unreadCount: number;
};

/** GET /api/dashboard/employee */
export type EmployeeDashboardData = {
  user: DashboardUser;
  today: MyClockStatus & { workedSeconds: number };
  /** Full time-clock state for the attendance card (live ticking, lunch-aware). */
  attendance: TodayAttendance;
  timer: ActiveTimer | null;
  week: {
    weekStart: string;
    totalSeconds: number;
    billableSeconds: number;
    capacityHours: number;
    entryCount: number;
  };
  recentEntries: RecentEntry[];
  timesheetStatus: TimesheetStatus;
  /** Fri/Sat/Sun in the user's timezone — the pending-timesheet banner window. */
  isEndOfWeek: boolean;
  notificationsPreview: NotificationsPreview;
};

export type TeamMemberStatus = 'clocked_in' | 'clocked_out' | 'absent' | 'off';

export type TeamTodayRow = {
  userId: string;
  fullName: string | null;
  email: string;
  avatarUrl: string | null;
  status: TeamMemberStatus;
  isLate: boolean;
  hoursToday: number;
  clockInAt: string | null;
  timezone: string;
};

export type TeamWeekRow = { userId: string; fullName: string; hours: number };

export type AttendanceTodaySummary = {
  present: number;
  absent: number;
  late: number;
  /** Not a working day / holiday for that person. */
  off: number;
  total: number;
};

/** GET /api/dashboard/manager (admin: whole org). */
export type ManagerDashboardData = {
  user: DashboardUser;
  myStatus: MyClockStatus;
  weekStart: string;
  pendingApprovals: { count: number; weekStarts: string[] };
  teamToday: TeamTodayRow[];
  teamWeek: TeamWeekRow[];
  attendanceToday: AttendanceTodaySummary;
  activeProjects: Array<{ id: string; name: string; color: string; hoursThisWeek: number }>;
  notificationsPreview: NotificationsPreview;
};

export type ActivityFeedItem = {
  id: string;
  type: string;
  description: string;
  actorName: string | null;
  link: string | null;
  createdAt: string;
};

export type DashboardWarning = {
  type: 'orphaned_reports';
  count: number;
  userIds: string[];
  message: string;
};

/** GET /api/dashboard/admin */
export type AdminDashboardData = {
  user: DashboardUser;
  myStatus: MyClockStatus;
  weekStart: string;
  org: {
    activeUsers: number;
    clockedInToday: number;
    hoursThisWeek: number;
    pendingApprovals: number;
    activeProjects: number;
  };
  /** Hours this week per manager's team ("Unassigned" = no manager). */
  teamWeek: TeamWeekRow[];
  attendanceToday: AttendanceTodaySummary;
  activityFeed: ActivityFeedItem[];
  warnings: DashboardWarning[];
  notificationsPreview: NotificationsPreview;
};
