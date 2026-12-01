import { redirect } from 'next/navigation';

import { ApprovalsQueue } from '@/components/team/ApprovalsQueue';
import { getCurrentUser } from '@/lib/auth';
import { getWeekStartForDateKey, isDateKey } from '@/lib/week';

export const metadata = { title: 'TimeSheet Approvals' };

/** Approval queue. `?week=YYYY-MM-DD` (from notifications) pre-filters to that week. */
export default async function TimesheetApprovalsPage({
  searchParams,
}: {
  searchParams: { week?: string | string[] };
}) {
  const user = await getCurrentUser();
  if (user.role === 'employee') redirect('/403');

  const requested = typeof searchParams.week === 'string' ? searchParams.week : undefined;
  const initialWeek = requested && isDateKey(requested) ? getWeekStartForDateKey(requested) : undefined;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">TimeSheet Approvals</h1>
        <p className="text-sm text-muted-foreground">
          {user.role === 'admin'
            ? 'Submitted timesheets from everyone in your organization.'
            : 'Submitted timesheets from your direct reports. Your own timesheet is approved by an admin.'}
        </p>
      </div>
      <ApprovalsQueue initialWeek={initialWeek} />
    </div>
  );
}
