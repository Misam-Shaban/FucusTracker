import type { ProjectMemberRole, ProjectStatus, Role } from '@/lib/db/schema';

/** JSON shapes returned by the Users / Projects Route Handlers (dates as ISO strings). */

export type UserListItem = {
  id: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  role: Role;
  managerId: string | null;
  managerName: string | null;
  department: string | null;
  designation: string | null;
  isActive: boolean;
  joinedAt: string;
};

export type UserDetail = UserListItem & {
  employeeId: string | null;
  phone: string | null;
  timezone: string;
  weeklyCapacityHours: number;
  workingDays: number[];
  lastActiveAt: string | null;
  directReports: { id: string; fullName: string | null; email: string; isActive: boolean }[];
  stats: {
    weekStartDate: string;
    thisWeekSeconds: number;
    lastSubmission: { weekStartDate: string; status: string; submittedAt: string | null } | null;
    recentEntries: {
      id: string;
      entryDate: string;
      durationSeconds: number;
      description: string;
      projectName: string | null;
      projectColor: string | null;
    }[];
  };
  /** What the viewer may do — computed server-side, used to show/hide UI. */
  permissions: { canEditAdmin: boolean; canEditSelf: boolean };
};

export type ProjectListItem = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  color: string;
  status: ProjectStatus;
  isBillableDefault: boolean;
  budgetHours: number | null;
  memberCount: number;
  totalHoursLogged: number;
  createdBy: string;
  createdAt: string;
  members: { userId: string; fullName: string | null; avatarUrl: string | null }[];
  canEdit: boolean;
};

export type ProjectDetail = Omit<ProjectListItem, 'members'> & {
  members: {
    userId: string;
    fullName: string | null;
    email: string;
    avatarUrl: string | null;
    roleInProject: ProjectMemberRole;
    isActive: boolean;
  }[];
  stats: {
    totalHoursLogged: number;
    budgetHours: number | null;
    budgetUsedPct: number | null;
    activeMembers: number;
    lastEntryAt: string | null;
  };
  recentEntries: {
    id: string;
    userId: string;
    userName: string | null;
    entryDate: string;
    durationSeconds: number;
    description: string;
  }[];
};
