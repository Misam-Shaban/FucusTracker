import { Send } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { formatDuration } from '@/lib/time';
import type { EmployeeDashboardData } from '@/types/dashboard';

/** Fri/Sat/Sun only, when this week is still draft/rejected and has time logged. */
export function PendingTimesheetBanner({ data }: { data: EmployeeDashboardData }) {
  const { week, timesheetStatus, isEndOfWeek } = data;
  const open = timesheetStatus === 'draft' || timesheetStatus === 'rejected';
  if (!isEndOfWeek || !open || week.totalSeconds === 0) return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm">
        Your week is <strong className="tabular-nums">{formatDuration(week.totalSeconds)}</strong>.
        {timesheetStatus === 'rejected' ? ' It was rejected — fix and resubmit?' : ' Submit it for approval?'}
      </p>
      <Button asChild size="sm">
        <Link href={`/track/timesheet?week=${week.weekStart}`}>
          <Send className="size-4" />
          Review &amp; submit
        </Link>
      </Button>
    </div>
  );
}
