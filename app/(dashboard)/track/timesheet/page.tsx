import { TimesheetWeekView } from '@/components/timesheet/timesheet-week-view';
import { getCurrentUser } from '@/lib/auth';
import { getWeekStartDateKey, getWeekStartForDateKey, isDateKey, todayDateKey } from '@/lib/week';

export const metadata = { title: 'TimeSheet' };

/** Weekly grid. `?week=YYYY-MM-DD` (any day — snapped to its Monday); default: current week. */
export default async function TimesheetPage({
  searchParams,
}: {
  searchParams: { week?: string | string[] };
}) {
  const user = await getCurrentUser();
  const tz = user.timezone;
  const now = new Date();
  const currentWeekStart = getWeekStartDateKey(now, tz);
  const requested = typeof searchParams.week === 'string' ? searchParams.week : undefined;
  const weekStart =
    requested && isDateKey(requested) ? getWeekStartForDateKey(requested) : currentWeekStart;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">TimeSheet</h1>
        <p className="text-sm text-muted-foreground">
          Your week at a glance. Click a cell to log time; open a day to edit entries.
        </p>
      </div>
      <TimesheetWeekView
        weekStart={weekStart}
        currentWeekStart={currentWeekStart}
        today={todayDateKey(tz, now)}
        tz={tz}
      />
    </div>
  );
}
