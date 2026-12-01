import { redirect } from 'next/navigation';

import { ComputerActivitiesPage } from '@/components/reports/activities/ComputerActivitiesPage';
import { getAllowedUserIds, getCurrentUser } from '@/lib/permissions';
import { listOrgCategories } from '@/lib/queries/reports-activities.queries';
import { getReportFilterOptions } from '@/lib/queries/reports-time.queries';
import { presetRange } from '@/lib/reports/date-presets';
import { todayDateKey } from '@/lib/week';

export const metadata = { title: 'Computer Activities' };

/**
 * Reports → Computer Activities. Missing `from`/`to` → redirect to "This week"
 * (user's timezone) so the URL is always a shareable, absolute range.
 */
export default async function ComputerActivitiesRoute({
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
    redirect(`/reports/computer-activities?${params}`);
  }

  const allowed = await getAllowedUserIds(user);
  const [{ users }, categories] = await Promise.all([
    getReportFilterOptions(user, allowed),
    listOrgCategories(user.organizationId),
  ]);

  return (
    <ComputerActivitiesPage
      viewer={{ id: user.id, role: user.role }}
      timeZone={user.timezone}
      today={today}
      defaultRange={defaultRange}
      options={{ users, categories }}
    />
  );
}
