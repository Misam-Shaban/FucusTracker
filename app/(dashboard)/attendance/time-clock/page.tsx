import { AttendanceTabs } from '@/components/attendance/AttendanceTabs';
import { TimeClockWidget } from '@/components/attendance/TimeClockWidget';

export const metadata = { title: 'Time Clock' };

/** Focus mode: big clock + Clock In / Clock Out. */
export default function TimeClockPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Time Clock</h1>
        <p className="text-sm text-muted-foreground">Clock in when you start, clock out when you finish.</p>
      </div>
      <AttendanceTabs />
      <TimeClockWidget focus />
    </div>
  );
}
