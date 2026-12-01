import { AttendanceTabs } from '@/components/attendance/AttendanceTabs';
import { AwayTimeTable } from '@/components/attendance/AwayTimeTable';
import { getCurrentUser } from '@/lib/auth';
import { todayDateKey } from '@/lib/week';

export const metadata = { title: 'Away Time' };

/** Manual away entries + auto idle from the Desktop Agent. */
export default async function AwayTimePage() {
  const user = await getCurrentUser();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Away Time</h1>
        <p className="text-sm text-muted-foreground">
          Breaks, meetings and personal time you log, plus idle time detected by the desktop agent.
        </p>
      </div>
      <AttendanceTabs />
      <AwayTimeTable
        viewer={{ id: user.id, role: user.role, timezone: user.timezone }}
        today={todayDateKey(user.timezone)}
      />
    </div>
  );
}
