import { redirect } from 'next/navigation';

import { TimeReportsPage } from '@/components/reports/time/TimeReportsPage';
import { getAllowedUserIds, getCurrentUser } from '@/lib/permissions';
import { getReportFilterOptions } from '@/lib/queries/reports-time.queries';
import { presetRange } from '@/lib/reports/date-presets';
import { todayDateKey } from '@/lib/week';

export const metadata = { title: 'Time Reports' };

/**
 * Reports → Time. Filters live in the URL; when `from`/`to` are missing we
 * redirect to "This week" (user's timezone) so the URL is always a shareable,
 * absolute range.
 */
export default async function TimeReportsRoute({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const user = await getCurrentUser();
  const today = todayDateKey(user.timezone);
  const defaultRange = presetRange('this_week', today);

  if (typeof searchParams.from !== 'string' || typeof searchParams.to !== 'string') {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams)) {
      if (typeof value === 'string' && key !== 'from' && key !== 'to') params.set(key, value);
    }
    params.set('from', defaultRange.from);
    params.set('to', defaultRange.to);
    redirect(`/reports/time?${params}`);
  }

  const allowed = await getAllowedUserIds(user);
  const options = await getReportFilterOptions(user, allowed);

  return (
    <TimeReportsPage
      viewer={{ id: user.id, role: user.role }}
      timeZone={user.timezone}
      today={today}
      defaultRange={defaultRange}
      options={options}
    />
  );
}
