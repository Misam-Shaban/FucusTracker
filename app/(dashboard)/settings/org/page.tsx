import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { isOrgSettingsTab } from '@/components/settings/org-tabs';
import { OrgSettingsSkeleton, OrgSettingsTabs } from '@/components/settings/OrgSettingsTabs';
import { getCurrentUser } from '@/lib/auth';
import { getOrgSettings } from '@/lib/queries/settings.queries';

export const metadata = { title: 'Organization settings' };

/** Org settings — Admin only (modules/settings.md §3.1). `?tab=` selects the tab. */
export default async function OrgSettingsPage({ searchParams }: { searchParams: { tab?: string | string[] } }) {
  const user = await getCurrentUser();
  if (user.role !== 'admin') redirect('/403');
  const settings = await getOrgSettings(user.organizationId);
  const initialTab = isOrgSettingsTab(searchParams.tab) ? searchParams.tab : 'general';

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Organization settings</h1>
        <p className="text-sm text-muted-foreground">
          {settings.name} — office hours, screenshots, activity categories and Desktop Agent defaults.
        </p>
      </div>
      <Suspense fallback={<OrgSettingsSkeleton />}>
        <OrgSettingsTabs initialSettings={settings} initialTab={initialTab} />
      </Suspense>
    </div>
  );
}
