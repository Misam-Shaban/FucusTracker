'use client';

import { Bell, CalendarClock, History, PlusCircle, Timer, TrendingUp } from 'lucide-react';
import Link from 'next/link';

import { TimerWidget } from '@/components/layout/timer-widget';
import { Button } from '@/components/ui/button';
import { useEmployeeDashboard } from '@/hooks/use-dashboard';

import { AttendanceTodayCard } from './AttendanceTodayCard';
import { ClockButton } from './ClockButton';
import { CardError, DashboardCard } from './DashboardCard';
import { GreetingCard, GreetingCardSkeleton } from './GreetingCard';
import { NotificationsPreview, NotificationsPreviewAction } from './NotificationsPreview';
import { PendingTimesheetBanner } from './PendingTimesheetBanner';
import { RecentEntriesList } from './RecentEntriesList';
import { ThisWeekCard } from './ThisWeekCard';

/** Employee home (modules/dashboard.md §2): personal day, week and recent work. */
export function EmployeeDashboard() {
  const q = useEmployeeDashboard();
  const d = q.data;

  return (
    <div className="space-y-6">
      {d ? (
        <GreetingCard
          user={d.user}
          status={d.today}
          actions={
            <>
              <ClockButton clockedIn={d.today.clockedIn} clockedOut={d.today.clockedOut} />
              <Button asChild size="sm" variant="outline">
                <Link href={`/track/timesheet/day/${d.attendance.date}`}>
                  <PlusCircle className="size-4" />
                  Add entry
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/track/timesheet">View timesheet</Link>
              </Button>
            </>
          }
        />
      ) : q.isError ? (
        <CardError error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <GreetingCardSkeleton />
      )}

      {d ? <PendingTimesheetBanner data={d} /> : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <DashboardCard title="Today’s timer" icon={Timer} query={q} skeletonHeight="h-10">
          {(data) => (
            <div className="space-y-3">
              <TimerWidget />
              <p className="text-xs text-muted-foreground">
                {data.timer
                  ? `Tracking ${data.timer.projectName ?? 'time'}${data.timer.description ? ` — ${data.timer.description}` : ''}`
                  : 'No timer running. Press play to start tracking.'}
              </p>
            </div>
          )}
        </DashboardCard>

        <DashboardCard title="This week" icon={TrendingUp} query={q}>
          {(data) => <ThisWeekCard week={data.week} />}
        </DashboardCard>

        <DashboardCard title="Attendance today" icon={CalendarClock} query={q}>
          {(data) => <AttendanceTodayCard attendance={data.attendance} />}
        </DashboardCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <DashboardCard
          title="Recent entries"
          icon={History}
          query={q}
          className="lg:col-span-2"
          skeletonHeight="h-40"
          action={() => (
            <Link href="/track/timesheet" className="text-xs text-muted-foreground hover:text-foreground">
              Open timesheet
            </Link>
          )}
        >
          {(data) => <RecentEntriesList entries={data.recentEntries} />}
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
