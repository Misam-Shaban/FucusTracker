import { AttendanceTabs } from '@/components/attendance/AttendanceTabs';
import { CalendarView } from '@/components/attendance/CalendarView';
import { isMonthKey } from '@/lib/attendance';
import { getCurrentUser } from '@/lib/auth';
import { todayDateKey } from '@/lib/week';

export const metadata = { title: 'Attendance' };

/**
 * Monthly calendar. `?month=YYYY-MM` (default: current month), or `?date=YYYY-MM-DD`
 * (opens that date's month — used by notification links), and `?userId=` (Manager/Admin).
 */
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: { month?: string | string[]; date?: string | string[]; userId?: string | string[] };
}) {
  const user = await getCurrentUser();
  const requested =
    typeof searchParams.month === 'string'
      ? searchParams.month
      : typeof searchParams.date === 'string'
        ? searchParams.date.slice(0, 7)
        : undefined;
  const month =
    requested && isMonthKey(requested) ? requested : todayDateKey(user.timezone).slice(0, 7);
  const userId =
    user.role !== 'employee' && typeof searchParams.userId === 'string' && searchParams.userId
      ? searchParams.userId
      : undefined;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Attendance</h1>
        <p className="text-sm text-muted-foreground">
          {user.role === 'employee'
            ? 'Your monthly attendance. Click a day for details.'
            : 'Monthly attendance. Switch person to see your team; click a day for details.'}
        </p>
      </div>
      <AttendanceTabs />
      <CalendarView
        viewer={{ id: user.id, role: user.role }}
        initialMonth={month}
        initialUserId={userId === user.id ? undefined : userId}
      />
    </div>
  );
}
