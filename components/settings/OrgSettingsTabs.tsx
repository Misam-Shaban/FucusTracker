'use client';

import { CalendarDays } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { HolidayManagerDialog } from '@/components/attendance/HolidayManagerDialog';
import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useOrgSettings } from '@/hooks/use-settings';
import { cn } from '@/lib/utils';
import { todayDateKey } from '@/lib/week';
import type { OrgSettings } from '@/types/settings';

import { AttendanceSettingsForm } from './AttendanceSettingsForm';
import { CategoriesManager } from './CategoriesManager';
import { GeneralSettingsForm } from './GeneralSettingsForm';
import { ORG_SETTINGS_TABS, isOrgSettingsTab, type OrgSettingsTab } from './org-tabs';
import { ScreenshotSettingsForm } from './ScreenshotSettingsForm';
import { SensitivePatternsEditor } from './SensitivePatternsEditor';
import { SettingsSection } from './settings-shared';

/** Org settings (Admin). Active tab lives in `?tab=` so it survives refresh / can be linked. */
export function OrgSettingsTabs({ initialSettings, initialTab }: { initialSettings: OrgSettings; initialTab: OrgSettingsTab }) {
  const timeZone = useUserTimeZone();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get('tab');
  const tab: OrgSettingsTab = isOrgSettingsTab(fromUrl) ? fromUrl : initialTab;
  const { data: settings = initialSettings } = useOrgSettings(initialSettings);

  function select(id: OrgSettingsTab) {
    const params = new URLSearchParams(searchParams);
    params.set('tab', id);
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  // Forms hold local state seeded from `settings`; re-key on save so they reset to the stored values.
  const formKey = settings.updatedAt;

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Organization settings" className="flex gap-1 overflow-x-auto border-b">
        {ORG_SETTINGS_TABS.map((t) => {
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`org-tab-${t.id}`}
              aria-selected={active}
              aria-controls={`org-panel-${t.id}`}
              onClick={() => select(t.id)}
              className={cn(
                '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`org-panel-${tab}`} aria-labelledby={`org-tab-${tab}`}>
        {tab === 'general' && <GeneralSettingsForm key={formKey} settings={settings} />}
        {tab === 'attendance' && <AttendanceSettingsForm key={formKey} settings={settings} />}
        {tab === 'screenshots' && <ScreenshotSettingsForm key={formKey} settings={settings} />}
        {tab === 'categories' && <CategoriesManager />}
        {tab === 'holidays' && <HolidaysPanel initialYear={Number(todayDateKey(timeZone).slice(0, 4))} />}
        {tab === 'agent' && <SensitivePatternsEditor key={formKey} settings={settings} />}
      </div>
    </div>
  );
}

/** Holidays are managed by the attendance module — reuse its dialog. */
function HolidaysPanel({ initialYear }: { initialYear: number }) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsSection
      title="Holidays"
      description="Company holidays are excluded from attendance (no absences) and shown on the calendar."
    >
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setOpen(true)}>
          <CalendarDays className="size-4" aria-hidden /> Manage holidays
        </Button>
        <Button asChild variant="outline">
          <Link href="/attendance">Open attendance calendar</Link>
        </Button>
      </div>
      <HolidayManagerDialog open={open} onOpenChange={setOpen} initialYear={initialYear} />
    </SettingsSection>
  );
}

export function OrgSettingsSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
