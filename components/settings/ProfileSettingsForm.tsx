'use client';

import { useClerk } from '@clerk/nextjs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { TimezoneInput } from '@/components/team/TimezoneInput';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { updateSelf } from '@/lib/actions/user.actions';
import { qk } from '@/lib/query-keys';
import { updateSelfSchema } from '@/lib/validations/user';

import { AvatarUploader } from './AvatarUploader';
import { SettingsSection } from './settings-shared';

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

export type ProfileUser = {
  id: string;
  email: string;
  fullName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  timezone: string;
  weeklyCapacityHours: number;
};

/** Profile (all users): basic info + avatar, preferences, account (modules/settings.md §3.2). */
export function ProfileSettingsForm({ user }: { user: ProfileUser }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { signOut } = useClerk();
  const form = useForm({
    resolver: zodResolver(updateSelfSchema.pick({ fullName: true, phone: true, timezone: true })),
    defaultValues: { fullName: user.fullName ?? '', phone: user.phone, timezone: user.timezone },
  });
  const { errors, isSubmitting, isDirty, dirtyFields } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    const changed = Object.fromEntries(
      Object.entries(values).filter(([k]) => dirtyFields[k as keyof typeof dirtyFields]),
    );
    const result = await updateSelf(changed);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('Profile saved');
    form.reset(values);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.me() }),
      queryClient.invalidateQueries({ queryKey: qk.user(user.id) }),
      queryClient.invalidateQueries({ queryKey: qk.users() }),
    ]);
    router.refresh();
  });

  function detectTimezone() {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    form.setValue('timezone', tz, { shouldDirty: true, shouldValidate: true });
  }

  return (
    <div className="grid max-w-2xl gap-6">
      <form onSubmit={onSubmit} noValidate className="grid gap-6">
        <SettingsSection title="Basic info">
          <div className="grid gap-4">
            <AvatarUploader userId={user.id} name={user.fullName} email={user.email} avatarUrl={user.avatarUrl} />
            <FormField label="Full name" htmlFor="profile-name" error={errors.fullName?.message}>
              <Input id="profile-name" autoComplete="name" {...form.register('fullName')} />
            </FormField>
            <FormField label="Email" htmlFor="profile-email" hint="Managed in your sign-in account.">
              <Input id="profile-email" value={user.email} readOnly disabled />
            </FormField>
            <FormField label="Phone" htmlFor="profile-phone" error={errors.phone?.message}>
              <Input
                id="profile-phone"
                type="tel"
                autoComplete="tel"
                {...form.register('phone', { setValueAs: emptyToNull })}
              />
            </FormField>
          </div>
        </SettingsSection>

        <SettingsSection title="Preferences">
          <div className="grid gap-4">
            <FormField
              label="Timezone"
              htmlFor="profile-tz"
              error={errors.timezone?.message}
              hint="Applies to new time entries and attendance from now on."
            >
              <div className="flex gap-2">
                <TimezoneInput id="profile-tz" {...form.register('timezone')} />
                <Button type="button" variant="outline" onClick={detectTimezone}>
                  Detect
                </Button>
              </div>
            </FormField>
            <FormField label="Weekly capacity" htmlFor="profile-capacity" hint="Set by an admin.">
              <Input id="profile-capacity" value={`${user.weeklyCapacityHours} hours`} readOnly disabled className="w-32" />
            </FormField>
          </div>
        </SettingsSection>

        <div>
          <Button type="submit" disabled={isSubmitting || !isDirty}>
            {isSubmitting ? 'Saving…' : 'Save profile'}
          </Button>
        </div>
      </form>

      <SettingsSection title="Account">
        <div className="space-y-3">
          <Button type="button" variant="outline" onClick={() => void signOut({ redirectUrl: '/sign-in' })}>
            Sign out
          </Button>
          <p className="text-sm text-muted-foreground">
            Need your account deleted? Contact an admin in your organization — they can deactivate it from Team → Users.
          </p>
        </div>
      </SettingsSection>
    </div>
  );
}
