'use client';

import { Activity, BarChart3, Bell, CheckSquare, Clock, FolderKanban, UserCheck, Users } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { useAdminDashboard } from '@/hooks/use-dashboard';

import { ActivityFeed } from './ActivityFeed';
import { AttendanceSummary } from './AttendanceSummary';
import { ClockButton } from './ClockButton';
import { CardError, DashboardCard } from './DashboardCard';
import { GreetingCard, GreetingCardSkeleton } from './GreetingCard';
import { NotificationsPreview, NotificationsPreviewAction } from './NotificationsPreview';
import { OrphanedWarningBanner } from './OrphanedWarningBanner';
import { StatCard, StatCardSkeleton } from './StatCard';
import { TeamWeekBarChart } from './TeamWeekBarChart';

/** Admin home (modules/dashboard.md §2): org snapshot, activity and warnings. */
export function AdminDashboard() {
  const q = useAdminDashboard();
  const d = q.data;

  return (
    <div className="space-y-6">
      {d ? (
        <GreetingCard
          user={d.user}
          status={d.myStatus}
          actions={
            <>
              <ClockButton clockedIn={d.myStatus.clockedIn} clockedOut={d.myStatus.clockedOut} />
              <Button asChild size="sm" variant="outline">
                <Link href="/team/users">Manage users</Link>
              </Button>
            </>
          }
        />
      ) : q.isError ? (
        <CardError error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <GreetingCardSkeleton />
      )}

      {d ? <OrphanedWarningBanner warnings={d.warnings} /> : null}

      <section aria-label="Organization snapshot" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {d ? (
          <>
            <StatCard
              label="Active users"
              value={d.org.activeUsers}
              hint={`${d.org.clockedInToday} clocked in today`}
              icon={Users}
              href="/team/users"
            />
            <StatCard
              label="Hours this week"
              value={`${d.org.hoursThisWeek.toFixed(1)}h`}
              hint="Org total, excluding idle"
              icon={Clock}
            />
            <StatCard
              label="Pending approvals"
              value={d.org.pendingApprovals}
              hint="Across all managers"
              icon={CheckSquare}
              href="/team/timesheet-approvals"
              tone={d.org.pendingApprovals > 0 ? 'attention' : 'default'}
            />
            <StatCard
              label="Active projects"
              value={d.org.activeProjects}
              icon={FolderKanban}
              href="/track/projects"
            />
          </>
        ) : q.isError ? null : (
          Array.from({ length: 4 }, (_, i) => <StatCardSkeleton key={i} />)
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <DashboardCard
          title="Hours this week by team"
          icon={BarChart3}
          query={q}
          className="lg:col-span-2"
          skeletonHeight="h-48"
        >
          {(data) => (
            <TeamWeekBarChart rows={data.teamWeek} caption="Hours logged this week per manager’s team" />
          )}
        </DashboardCard>
        <DashboardCard title="Attendance today" icon={UserCheck} query={q}>
          {(data) => <AttendanceSummary summary={data.attendanceToday} />}
        </DashboardCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <DashboardCard
          title="Recent activity"
          icon={Activity}
          query={q}
          className="lg:col-span-2"
          skeletonHeight="h-48"
        >
          {(data) => <ActivityFeed items={data.activityFeed} />}
        </DashboardCard>
        <DashboardCard
          title="Notifications"
          icon={Bell}
          query={q}
          action={() => <NotificationsPreviewAction />}
        >
          {(data) => <NotificationsPreview preview={data.notificationsPreview} />}
        </DashboardCard>
      </div>
    </div>
  );
}
