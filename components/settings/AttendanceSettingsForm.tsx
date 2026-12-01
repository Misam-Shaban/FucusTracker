'use client';

import { useState, type FormEvent } from 'react';

import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { OrgSettings } from '@/types/settings';

import { SaveButton, SettingsSection, WEEKDAYS, diffPatch, useSaveOrgSettings } from './settings-shared';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Attendance: office hours, grace period, lunch window, default working days. */
export function AttendanceSettingsForm({ settings }: { settings: OrgSettings }) {
  const [officeStartTime, setOfficeStart] = useState(settings.officeStartTime);
  const [officeEndTime, setOfficeEnd] = useState(settings.officeEndTime);
  const [grace, setGrace] = useState(String(settings.gracePeriodMinutes));
  const [lunchStartTime, setLunchStart] = useState(settings.lunchStartTime);
  const [lunchEndTime, setLunchEnd] = useState(settings.lunchEndTime);
  const [days, setDays] = useState<number[]>(settings.defaultWorkingDays);
  const { save, pending } = useSaveOrgSettings();

  const graceNum = Number(grace);
  const errors = {
    officeStartTime: HHMM.test(officeStartTime) ? undefined : 'Use HH:MM',
    officeEndTime: !HHMM.test(officeEndTime)
      ? 'Use HH:MM'
      : officeEndTime <= officeStartTime
        ? 'Office end must be after start'
        : undefined,
    grace: Number.isInteger(graceNum) && graceNum >= 0 && graceNum <= 60 ? undefined : '0–60 minutes',
    lunchStartTime: !HHMM.test(lunchStartTime)
      ? 'Use HH:MM'
      : lunchStartTime < officeStartTime
        ? 'Lunch must start within office hours'
        : undefined,
    lunchEndTime: !HHMM.test(lunchEndTime)
      ? 'Use HH:MM'
      : lunchEndTime <= lunchStartTime
        ? 'Lunch end must be after start'
        : lunchEndTime > officeEndTime
          ? 'Lunch must end within office hours'
          : undefined,
  };
  const invalid = Object.values(errors).some(Boolean);

  const patch = diffPatch(settings, {
    officeStartTime,
    officeEndTime,
    gracePeriodMinutes: graceNum,
    lunchStartTime,
    lunchEndTime,
    defaultWorkingDays: [...days].sort((a, b) => a - b),
  });
  const dirty = Object.keys(patch).length > 0;

  function toggleDay(d: number) {
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (invalid) return;
    await save(patch, 'Attendance settings saved — statuses update on next view');
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <SettingsSection
        title="Attendance"
        description="Used to compute late / early / half-day statuses. Changes apply on the next view of attendance pages; finalized days are not recomputed."
      >
        <div className="grid max-w-xl gap-4">
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Office start" htmlFor="att-start" error={errors.officeStartTime}>
              <Input id="att-start" type="time" value={officeStartTime} onChange={(e) => setOfficeStart(e.target.value)} />
            </FormField>
            <FormField label="Office end" htmlFor="att-end" error={errors.officeEndTime}>
              <Input id="att-end" type="time" value={officeEndTime} onChange={(e) => setOfficeEnd(e.target.value)} />
            </FormField>
          </div>
          <FormField
            label="Grace period (minutes)"
            htmlFor="att-grace"
            error={errors.grace}
            hint="Clock-ins within this many minutes after office start are on time."
          >
            <Input
              id="att-grace"
              type="number"
              min={0}
              max={60}
              className="w-32"
              value={grace}
              onChange={(e) => setGrace(e.target.value)}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Lunch start" htmlFor="att-lunch-start" error={errors.lunchStartTime}>
              <Input id="att-lunch-start" type="time" value={lunchStartTime} onChange={(e) => setLunchStart(e.target.value)} />
            </FormField>
            <FormField label="Lunch end" htmlFor="att-lunch-end" error={errors.lunchEndTime}>
              <Input id="att-lunch-end" type="time" value={lunchEndTime} onChange={(e) => setLunchEnd(e.target.value)} />
            </FormField>
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Default working days</legend>
            <div className="flex flex-wrap gap-1.5" role="group">
              {WEEKDAYS.map((d) => {
                const on = days.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    aria-pressed={on}
                    aria-label={d.long}
                    onClick={() => toggleDay(d.value)}
                    className={cn(
                      'h-9 w-12 rounded-md border text-sm transition-colors',
                      on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent',
                    )}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Given to members who join from now on. Existing users keep their own working days (edit them in Team → Users).
            </p>
          </fieldset>
          <div>
            <SaveButton dirty={dirty && !invalid} pending={pending} />
          </div>
        </div>
      </SettingsSection>
    </form>
  );
}
