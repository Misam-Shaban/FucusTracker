'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { settingsErrorMessage, useSettingsAction } from '@/hooks/use-settings';
import { updateOrgSettings } from '@/lib/actions/settings.actions';
import { qk } from '@/lib/query-keys';
import type { OrgSettingsInput } from '@/lib/validations/settings';
import type { OrgSettings } from '@/types/settings';

/** Shared bits for the org settings forms. */

/** 0=Sun..6=Sat, displayed Monday-first. */
export const WEEKDAYS = [
  { value: 1, short: 'Mon', long: 'Monday' },
  { value: 2, short: 'Tue', long: 'Tuesday' },
  { value: 3, short: 'Wed', long: 'Wednesday' },
  { value: 4, short: 'Thu', long: 'Thursday' },
  { value: 5, short: 'Fri', long: 'Friday' },
  { value: 6, short: 'Sat', long: 'Saturday' },
  { value: 0, short: 'Sun', long: 'Sunday' },
] as const;

export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function SaveButton({ dirty, pending, label = 'Save changes' }: { dirty: boolean; pending: boolean; label?: string }) {
  return (
    <Button type="submit" disabled={!dirty || pending}>
      {pending ? 'Saving…' : label}
    </Button>
  );
}

/**
 * Patch org settings. On success: cache updated, attendance/dashboard queries
 * refetched (office hours change statuses) and server components refreshed.
 * Returns the saved settings, or null on failure (already toasted).
 */
export function useSaveOrgSettings() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const mutation = useSettingsAction(updateOrgSettings, [
    ...qk.attendance.prefixes(),
    qk.dashboard.all(),
  ]);

  async function save(patch: OrgSettingsInput, successMessage = 'Settings saved'): Promise<OrgSettings | null> {
    try {
      const saved = await mutation.mutateAsync(patch);
      queryClient.setQueryData(qk.settings.org(), saved);
      toast.success(successMessage);
      router.refresh();
      return saved;
    } catch (error) {
      toast.error(settingsErrorMessage(error, 'Could not save settings'));
      return null;
    }
  }

  return { save, pending: mutation.isPending };
}

/** Only the keys whose value differs from `current` (patch semantics). */
export function diffPatch<T extends Partial<OrgSettings>>(current: OrgSettings, next: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(next).filter(([k, v]) => JSON.stringify(current[k as keyof OrgSettings]) !== JSON.stringify(v)),
  ) as Partial<T>;
}
