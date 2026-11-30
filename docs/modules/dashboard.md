# Dashboard (Home) — FocusTracker

## 1. Overview
Landing page after login. Role-based widgets showing personalized +
team + org summary.

**Module Owner:** Dashboard (route: `/`)
**Primary Users:** All (widgets vary by role)
**Data:** Aggregates from time_entries, timesheets, attendance_records, notifications

## 2. Role-Based Layouts

### Employee Dashboard
- **Greeting card:** "Good morning, Ali" + today's date + current status (Clocked In / Not Clocked In)
- **Today's timer widget:** Active timer or "Start Timer" quick action
- **This week card:** Total hours, billable, vs capacity progress bar
- **Attendance today:** Clock-in time, worked hours, expected remaining
- **Recent entries:** Last 5 time entries (with edit quick action)
- **Pending timesheet banner:** "Your week is X hours. Submit?" (if Friday+ and draft)
- **Notifications preview:** Last 3 unread
- **Quick actions:** Start Timer, Add Manual Entry, View Timesheet, Clock In/Out

### Manager Dashboard
- **Greeting + status**
- **Approvals pending card:** "5 timesheets awaiting approval" + Review button
- **Team today card:** Table — each team member + status (Clocked In / Away / Absent) + hours today
- **Team week snapshot:** Bar chart — hours per team member this week
- **Attendance today:** Team — who clocked in, who's absent
- **Projects card:** Active projects with team hours this week
- **Notifications preview**

### Admin Dashboard
- **Org snapshot cards:**
  - Active users (count + today's clocked in)
  - Hours this week (org total)
  - Pending approvals (all managers)
  - Active projects
- **Manager-level widgets (view-only)**
- **Attendance summary:** Org-wide today
- **Recent activity feed:** New joins, submissions, approvals (last 10)
- **Orphaned warnings:** Manager deactivated → "3 users need manager reassignment"
- **Notifications preview**

## 3. API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/dashboard/employee` | Employee widgets |
| GET | `/api/dashboard/manager` | Manager widgets |
| GET | `/api/dashboard/admin` | Admin widgets |

Each returns everything needed in one call (avoid N+1 on load).

### GET /api/dashboard/employee — Response
```ts
{
  user: { fullName, role },
  today: { clockedIn: boolean, clockInAt: string|null, workedSeconds: number },
  timer: { active: boolean, startTime, projectName, description } | null,
  week: { totalSeconds, billableSeconds, capacityHours, entryCount },
  recentEntries: [{ id, projectName, projectColor, description, durationSeconds, entryDate }],
  timesheetStatus: 'draft' | 'submitted' | 'approved' | 'rejected',
  notificationsPreview: [{ id, title, isRead, createdAt }],
}
GET /api/dashboard/manager — Response

{
  pendingApprovals: { count, weekStarts: [...] },
  teamToday: Array<{
    userId, fullName, avatarUrl,
    status: 'clocked_in' | 'clocked_out' | 'absent',
    hoursToday, clockInAt
  }>,
  teamWeek: Array<{ userId, fullName, hours }>,
  attendanceToday: { present, absent, late, total },
  activeProjects: Array<{ id, name, color, hoursThisWeek }>,
  notificationsPreview: [...],
}
GET /api/dashboard/admin — Response
{
  org: {
    activeUsers, clockedInToday, hoursThisWeek, pendingApprovals, activeProjects
  },
  teamWeek (all managers aggregated),
  attendanceToday: { present, absent, late, total },
  activityFeed: [{ type, description, actorName, createdAt }],
  warnings: [{ type: 'orphaned_reports', count, userIds }],
  notificationsPreview: [...],
}
4. UI Pages & Components
Page: / (route in (dashboard) group)

Components:

DashboardRouter — decides which view by role

EmployeeDashboard — layout with widgets

ManagerDashboard

AdminDashboard

GreetingCard

TimerWidget (reused from timesheet module)

StatCard — number + label + trend

ThisWeekCard — progress bar

AttendanceTodayCard

RecentEntriesList

PendingTimesheetBanner

ApprovalsPendingCard

TeamTodayTable

TeamWeekBarChart (Recharts)

OrgSnapshotCards

ActivityFeed

OrphanedWarningBanner

NotificationsPreview

5. Business Logic
Data Fetching
On mount, one API call based on role.

TanStack Query with refetchInterval: 60000 (60s polling).

Loading: skeletons for each card (not full-page spinner).

Attendance Status (teamToday)
// For each team member:
const today = await getTodayAttendance(userId);
if (!today) status = 'absent';
else if (today.clockInAt && !today.clockOutAt) status = 'clocked_in';
else status = 'clocked_out';
Week Calculation
Current week = Monday→Sunday in user's timezone.

Uses lib/week.ts helpers.

Activity Feed (Admin)
Last 10 events from:

notifications where type in ('timesheet_submitted', 'timesheet_approved', 'user_joined')

audit_logs where action in ('user.role_change', 'timesheet.unlock')
Merged + sorted by timestamp desc.

Warnings (Admin)
Orphaned reports: users with manager_id pointing to inactive user.

Orphaned projects: projects with 0 active members (future).

6. Edge Cases
Case	Behavior
New employee, no data yet	Show zeros + friendly "Get started" hints
Manager with 0 reports	Show "No team members assigned"
Offline/network error	Error state per card with retry button
Timezone change mid-day	Card recalculates on next fetch
Active timer running	TimerWidget shows elapsed (client-side ticking)
Pending timesheet on non-Friday	Banner hidden (only Fri/Sat/Sun)
No notifications	Show "All caught up"
7. Deliverables Checklist
□ API: employee, manager, admin
□ DashboardRouter
□ 3 dashboard layouts
□ All shared widgets (StatCard, TimerWidget reused)
□ Skeletons for each card
□ Error states with retry
□ Empty states
□ TanStack Query polling 60s


