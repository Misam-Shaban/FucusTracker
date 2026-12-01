'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { updateSelf } from '@/lib/actions/user.actions';
import { qk } from '@/lib/query-keys';
import { updateSelfSchema } from '@/lib/validations/user';

import { TimezoneInput } from './TimezoneInput';

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** Self edit — name, phone, avatar URL, timezone only (modules/team-users.md §6). */
export function ProfileEditForm({
  user,
}: {
  user: {
    id: string;
    fullName: string | null;
    phone: string | null;
    avatarUrl: string | null;
    timezone: string;
  };
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const form = useForm({
    resolver: zodResolver(updateSelfSchema),
    defaultValues: {
      fullName: user.fullName ?? '',
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      timezone: user.timezone,
    },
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
    <form onSubmit={onSubmit} className="grid max-w-xl gap-4" noValidate>
      <FormField label="Full name" htmlFor="profile-name" error={errors.fullName?.message}>
        <Input id="profile-name" autoComplete="name" {...form.register('fullName')} />
      </FormField>
      <FormField label="Phone" htmlFor="profile-phone" error={errors.phone?.message}>
        <Input
          id="profile-phone"
          type="tel"
          autoComplete="tel"
          {...form.register('phone', { setValueAs: emptyToNull })}
        />
      </FormField>
      <FormField
        label="Avatar URL"
        htmlFor="profile-avatar"
        error={errors.avatarUrl?.message}
        hint="Your Clerk profile photo may replace this when your account changes."
      >
        <Input
          id="profile-avatar"
          type="url"
          placeholder="https://…"
          {...form.register('avatarUrl', { setValueAs: emptyToNull })}
        />
      </FormField>
      <FormField
        label="Timezone"
        htmlFor="profile-tz"
        error={errors.timezone?.message}
        hint="Applies to new time entries only."
      >
        <div className="flex gap-2">
          <TimezoneInput id="profile-tz" {...form.register('timezone')} />
          <Button type="button" variant="outline" onClick={detectTimezone}>
            Detect
          </Button>
        </div>
      </FormField>
      <div>
        <Button type="submit" disabled={isSubmitting || !isDirty}>
          {isSubmitting ? 'Saving…' : 'Save profile'}
        </Button>
      </div>
    </form>
  );
}
