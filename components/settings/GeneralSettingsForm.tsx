'use client';

import { useState, type FormEvent } from 'react';

import { TimezoneInput } from '@/components/team/TimezoneInput';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isValidTimeZone } from '@/lib/week';
import type { OrgSettings } from '@/types/settings';

import { SaveButton, SettingsSection, WEEKDAYS, diffPatch, useSaveOrgSettings } from './settings-shared';

/** General: company name (read-only, from Clerk), timezone, week start, default capacity. */
export function GeneralSettingsForm({ settings }: { settings: OrgSettings }) {
  const [timezone, setTimezone] = useState(settings.timezone);
  const [weekStartDay, setWeekStartDay] = useState(settings.weekStartDay);
  const [capacity, setCapacity] = useState(String(settings.defaultWeeklyCapacityHours));
  const { save, pending } = useSaveOrgSettings();

  const tzError = timezone && !isValidTimeZone(timezone) ? 'Unknown timezone' : undefined;
  const capacityNum = Number(capacity);
  const capacityError =
    !Number.isInteger(capacityNum) || capacityNum < 1 || capacityNum > 80 ? 'Whole hours between 1 and 80' : undefined;

  const patch = diffPatch(settings, {
    timezone: timezone.trim(),
    weekStartDay,
    defaultWeeklyCapacityHours: capacityNum,
  });
  const dirty = Object.keys(patch).length > 0;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (tzError || capacityError) return;
    await save(patch);
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <SettingsSection title="General" description="Organization-wide defaults.">
        <div className="grid max-w-xl gap-4">
          <FormField label="Company name" htmlFor="org-name" hint="Managed in your Clerk organization settings.">
            <Input id="org-name" value={settings.name} readOnly disabled />
          </FormField>
          <FormField
            label="Timezone"
            htmlFor="org-tz"
            error={tzError}
            hint="Default for newly joined users; office hours are evaluated in each user's timezone."
          >
            <TimezoneInput id="org-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          </FormField>
          <FormField
            label="Week starts on"
            htmlFor="org-week-start"
            hint="Only affects how new weeks are computed — existing timesheets are unchanged."
          >
            <Select value={String(weekStartDay)} onValueChange={(v) => setWeekStartDay(Number(v))}>
              <SelectTrigger id="org-week-start" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WEEKDAYS.map((d) => (
                  <SelectItem key={d.value} value={String(d.value)}>
                    {d.long}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            label="Default weekly capacity (hours)"
            htmlFor="org-capacity"
            error={capacityError}
            hint="TimeSheet: applied to new members. Admins can override per user."
          >
            <Input
              id="org-capacity"
              type="number"
              min={1}
              max={80}
              className="w-32"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </FormField>
          <div>
            <SaveButton dirty={dirty && !tzError && !capacityError} pending={pending} />
          </div>
        </div>
      </SettingsSection>
    </form>
  );
}
