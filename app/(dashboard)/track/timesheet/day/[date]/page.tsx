import { format, parseISO } from 'date-fns';
import { notFound } from 'next/navigation';

import { DailyEntryList } from '@/components/timesheet/daily-entry-list';
import { getCurrentUser } from '@/lib/auth';
import { isDateKey, todayDateKey } from '@/lib/week';

export function generateMetadata({ params }: { params: { date: string } }) {
  return { title: isDateKey(params.date) ? `TimeSheet · ${params.date}` : 'TimeSheet' };
}

/** Daily list view for one user-local date. */
export default async function TimesheetDayPage({ params }: { params: { date: string } }) {
  if (!isDateKey(params.date)) notFound();
  const user = await getCurrentUser();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {format(parseISO(params.date), 'EEEE')}
        </h1>
        <p className="text-sm text-muted-foreground">All entries for this day.</p>
      </div>
      <DailyEntryList date={params.date} today={todayDateKey(user.timezone)} tz={user.timezone} />
    </div>
  );
}
