'use client';

import { useState, type FormEvent } from 'react';

import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { OrgSettings } from '@/types/settings';

import { SaveButton, SettingsSection, diffPatch, useSaveOrgSettings } from './settings-shared';

/** Screenshots: enabled toggle, capture interval (5–30 min), retention (7–90 days). */
export function ScreenshotSettingsForm({ settings }: { settings: OrgSettings }) {
  const [enabled, setEnabled] = useState(settings.screenshotEnabled);
  const [interval, setInterval] = useState(settings.screenshotIntervalMinutes);
  const [retention, setRetention] = useState(String(settings.screenshotRetentionDays));
  const { save, pending } = useSaveOrgSettings();

  const retentionNum = Number(retention);
  const retentionError =
    Number.isInteger(retentionNum) && retentionNum >= 7 && retentionNum <= 90 ? undefined : '7–90 days';

  const patch = diffPatch(settings, {
    screenshotEnabled: enabled,
    screenshotIntervalMinutes: interval,
    screenshotRetentionDays: retentionNum,
  });
  const dirty = Object.keys(patch).length > 0;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (retentionError) return;
    await save(patch, 'Screenshot settings saved — agents pick them up within 5 minutes');
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <SettingsSection
        title="Screenshots"
        description="Captured by the Desktop Agent. Agents refresh their config every 5 minutes."
      >
        <div className="grid max-w-xl gap-5">
          <div className="flex items-center justify-between gap-4 rounded-md border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="ss-enabled">Capture screenshots</Label>
              <p className="text-xs text-muted-foreground">
                When off, agents stop capturing and uploads are rejected.
              </p>
            </div>
            <Switch id="ss-enabled" checked={enabled} onCheckedChange={setEnabled} />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="ss-interval">Interval</Label>
              <span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
                every {interval} min
              </span>
            </div>
            <input
              id="ss-interval"
              type="range"
              min={5}
              max={30}
              step={1}
              value={interval}
              disabled={!enabled}
              onChange={(e) => setInterval(Number(e.target.value))}
              className="w-full accent-primary disabled:opacity-50"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>5 min</span>
              <span>30 min</span>
            </div>
          </div>
          <FormField
            label="Retention (days)"
            htmlFor="ss-retention"
            error={retentionError}
            hint="How long screenshots are kept (7–90 days)."
          >
            <Input
              id="ss-retention"
              type="number"
              min={7}
              max={90}
              className="w-32"
              value={retention}
              onChange={(e) => setRetention(e.target.value)}
            />
          </FormField>
          <div>
            <SaveButton dirty={dirty && !retentionError} pending={pending} />
          </div>
        </div>
      </SettingsSection>
    </form>
  );
}
