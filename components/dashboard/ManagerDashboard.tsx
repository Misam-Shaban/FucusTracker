'use client';

import { BarChart3, Bell, CheckSquare, FolderKanban, UserCheck, Users } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { useManagerDashboard } from '@/hooks/use-dashboard';

import { ApprovalsPendingCard } from './ApprovalsPendingCard';
import { AttendanceSummary } from './AttendanceSummary';
import { ClockButton } from './ClockButton';
import { CardError, DashboardCard } from './DashboardCard';
import { GreetingCard, GreetingCardSkeleton } from './GreetingCard';
import { NotificationsPreview, NotificationsPreviewAction } from './NotificationsPreview';
import { ProjectsCard } from './ProjectsCard';
import { TeamTodayTable } from './TeamTodayTable';
import { TeamWeekBarChart } from './TeamWeekBarChart';

/** Manager home (modules/dashboard.md §2): approvals + direct reports' day and week. */
export function ManagerDashboard() {
  const q = useManagerDashboard();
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
                <Link href="/track/timesheet">My timesheet</Link>
              </Button>
            </>
          }
        />
      ) : q.isError ? (
        <CardError error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <GreetingCardSkeleton />
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <DashboardCard title="Approvals pending" icon={CheckSquare} query={q}>
          {(data) => <ApprovalsPendingCard pending={data.pendingApprovals} />}
        </DashboardCard>
        <DashboardCard title="Attendance today" icon={UserCheck} query={q}>
          {(data) => <AttendanceSummary summary={data.attendanceToday} />}
        </DashboardCard>
        <DashboardCard
          title="Notifications"
          icon={Bell}
          query={q}
          className="md:col-span-2 xl:col-span-1"
          action={() => <NotificationsPreviewAction />}
        >
          {(data) => <NotificationsPreview preview={data.notificationsPreview} />}
        </DashboardCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <DashboardCard
          title="Team today"
          icon={Users}
          query={q}
          className="lg:col-span-2"
          skeletonHeight="h-48"
        >
          {(data) => <TeamTodayTable rows={data.teamToday} />}
        </DashboardCard>
        <DashboardCard title="Projects this week" icon={FolderKanban} query={q} skeletonHeight="h-40">
          {(data) => <ProjectsCard projects={data.activeProjects} />}
        </DashboardCard>
      </div>

      <DashboardCard title="Team hours this week" icon={BarChart3} query={q} skeletonHeight="h-48">
        {(data) => (
          <TeamWeekBarChart rows={data.teamWeek} caption="Hours logged this week per team member" />
        )}
      </DashboardCard>
    </div>
  );
}
