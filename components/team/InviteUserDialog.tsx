'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { displayName } from '@/hooks/use-users';
import { inviteUser } from '@/lib/actions/user.actions';
import type { Role } from '@/lib/db/schema';
import { qk } from '@/lib/query-keys';
import { inviteUserSchema } from '@/lib/validations/user';
import type { UserListItem } from '@/types/team';

import { ROLE_LABELS } from './UserBadges';

const NONE = '__none__';
const emptyToUndefined = (v: unknown) =>
  typeof v === 'string' && v.trim() === '' ? undefined : v;

/**
 * Invite by email (Clerk Organization invitation).
 * Admin: any role + manager. Manager: employees only, reporting to themselves.
 */
export function InviteUserDialog({
  actorRole,
  managers,
}: {
  actorRole: Role;
  managers: UserListItem[];
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const isAdmin = actorRole === 'admin';

  const form = useForm({
    resolver: zodResolver(inviteUserSchema),
    defaultValues: {
      email: '',
      fullName: '',
      role: 'employee' as Role,
      managerId: undefined,
      department: undefined,
      designation: undefined,
      weeklyCapacityHours: 40,
    },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    const result = await inviteUser(values);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(`Invitation sent to ${values.email}`);
    await queryClient.invalidateQueries({ queryKey: qk.users() });
    form.reset();
    setOpen(false);
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) form.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <UserPlus aria-hidden />
          Invite user
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Invite user</DialogTitle>
          <DialogDescription>
            They&apos;ll get an email to join your organization. They appear in the list once they
            accept.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <FormField label="Email" htmlFor="invite-email" error={errors.email?.message} className="sm:col-span-2">
            <Input id="invite-email" type="email" autoComplete="off" {...form.register('email')} />
          </FormField>
          <FormField label="Full name" htmlFor="invite-name" error={errors.fullName?.message} className="sm:col-span-2">
            <Input id="invite-name" autoComplete="off" {...form.register('fullName')} />
          </FormField>

          <FormField label="Role" error={errors.role?.message}>
            <Controller
              control={form.control}
              name="role"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={!isAdmin}>
                  <SelectTrigger aria-label="Role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(isAdmin ? (['employee', 'manager', 'admin'] as const) : (['employee'] as const)).map(
                      (r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>

          <FormField
            label="Weekly capacity (h)"
            htmlFor="invite-capacity"
            error={errors.weeklyCapacityHours?.message}
          >
            <Input
              id="invite-capacity"
              type="number"
              min={1}
              max={80}
              {...form.register('weeklyCapacityHours', { valueAsNumber: true })}
            />
          </FormField>

          {isAdmin ? (
            <FormField label="Manager" error={errors.managerId?.message} className="sm:col-span-2">
              <Controller
                control={form.control}
                name="managerId"
                render={({ field }) => (
                  <Select
                    value={field.value ?? NONE}
                    onValueChange={(v) => field.onChange(v === NONE ? undefined : v)}
                  >
                    <SelectTrigger aria-label="Manager">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No manager</SelectItem>
                      {managers.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {displayName(m)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
          ) : (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              The new employee will report to you.
            </p>
          )}

          <FormField label="Department" htmlFor="invite-dept" error={errors.department?.message}>
            <Input id="invite-dept" {...form.register('department', { setValueAs: emptyToUndefined })} />
          </FormField>
          <FormField label="Designation" htmlFor="invite-desig" error={errors.designation?.message}>
            <Input id="invite-desig" {...form.register('designation', { setValueAs: emptyToUndefined })} />
          </FormField>

          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Sending…' : 'Send invite'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
