'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { displayName, useUserDetail } from '@/hooks/use-users';
import { updateUserAdmin } from '@/lib/actions/user.actions';
import { qk } from '@/lib/query-keys';
import { updateUserAdminSchema } from '@/lib/validations/user';
import type { UserDetail, UserListItem } from '@/types/team';

import { ROLE_LABELS } from './UserBadges';
import { TimezoneInput } from './TimezoneInput';

const NONE = '__none__';
const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** Admin full edit (modules/team-users.md §6 PATCH /api/users/:id). */
export function EditUserDialog({
  userId,
  open,
  onOpenChange,
  managers,
}: {
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  managers: UserListItem[];
}) {
  const { data, isLoading, error } = useUserDetail(userId, open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
          <DialogDescription>
            {data ? `${displayName(data)} · ${data.email}` : 'Role, manager and work settings.'}
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : error ? (
          <p className="py-8 text-center text-sm text-destructive">{error.message}</p>
        ) : data ? (
          <EditUserForm
            key={data.id}
            user={data}
            managers={managers.filter((m) => m.id !== data.id)}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EditUserForm({
  user,
  managers,
  onDone,
}: {
  user: UserDetail;
  managers: UserListItem[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const form = useForm({
    resolver: zodResolver(updateUserAdminSchema),
    defaultValues: {
      fullName: user.fullName ?? '',
      role: user.role,
      managerId: user.managerId,
      department: user.department,
      designation: user.designation,
      employeeId: user.employeeId,
      phone: user.phone,
      timezone: user.timezone,
      weeklyCapacityHours: user.weeklyCapacityHours,
      workingDays: user.workingDays,
    },
  });
  const { errors, isSubmitting, dirtyFields } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    // Send only what changed (PATCH semantics).
    const changed = Object.fromEntries(
      Object.entries(values).filter(([k]) => dirtyFields[k as keyof typeof dirtyFields]),
    );
    const result = await updateUserAdmin(user.id, changed);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('User updated');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.users() }),
      queryClient.invalidateQueries({ queryKey: qk.user(user.id) }),
    ]);
    onDone();
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <FormField label="Full name" htmlFor="edit-name" error={errors.fullName?.message} className="sm:col-span-2">
        <Input id="edit-name" {...form.register('fullName')} />
      </FormField>

      <FormField label="Role" error={errors.role?.message}>
        <Controller
          control={form.control}
          name="role"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger aria-label="Role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['employee', 'manager', 'admin'] as const).map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>

      <FormField label="Manager" error={errors.managerId?.message}>
        <Controller
          control={form.control}
          name="managerId"
          render={({ field }) => (
            <Select
              value={field.value ?? NONE}
              onValueChange={(v) => field.onChange(v === NONE ? null : v)}
            >
              <SelectTrigger aria-label="Manager">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No manager</SelectItem>
                {/* Keep the current manager selectable even if no longer eligible. */}
                {user.managerId && !managers.some((m) => m.id === user.managerId) ? (
                  <SelectItem value={user.managerId}>{user.managerName ?? 'Current manager'}</SelectItem>
                ) : null}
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

      <FormField label="Department" htmlFor="edit-dept" error={errors.department?.message}>
        <Input id="edit-dept" {...form.register('department', { setValueAs: emptyToNull })} />
      </FormField>
      <FormField label="Designation" htmlFor="edit-desig" error={errors.designation?.message}>
        <Input id="edit-desig" {...form.register('designation', { setValueAs: emptyToNull })} />
      </FormField>
      <FormField label="Employee ID" htmlFor="edit-empid" error={errors.employeeId?.message}>
        <Input id="edit-empid" {...form.register('employeeId', { setValueAs: emptyToNull })} />
      </FormField>
      <FormField label="Phone" htmlFor="edit-phone" error={errors.phone?.message}>
        <Input id="edit-phone" type="tel" {...form.register('phone', { setValueAs: emptyToNull })} />
      </FormField>
      <FormField label="Timezone" htmlFor="edit-tz" error={errors.timezone?.message}>
        <TimezoneInput id="edit-tz" {...form.register('timezone')} />
      </FormField>
      <FormField
        label="Weekly capacity (h)"
        htmlFor="edit-capacity"
        error={errors.weeklyCapacityHours?.message}
      >
        <Input
          id="edit-capacity"
          type="number"
          min={1}
          max={80}
          {...form.register('weeklyCapacityHours', { valueAsNumber: true })}
        />
      </FormField>

      <FormField label="Working days" error={errors.workingDays?.message} className="sm:col-span-2">
        <Controller
          control={form.control}
          name="workingDays"
          render={({ field }) => (
            <div className="flex flex-wrap gap-3">
              {DAYS.map((label, day) => {
                const checked = field.value?.includes(day) ?? false;
                return (
                  <label key={label} className="flex items-center gap-1.5 text-sm">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(c) => {
                        const current = field.value ?? [];
                        field.onChange(
                          c ? [...current, day].sort((a, b) => a - b) : current.filter((d) => d !== day),
                        );
                      }}
                    />
                    {label}
                  </label>
                );
              })}
            </div>
          )}
        />
      </FormField>

      <DialogFooter className="sm:col-span-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save changes'}
        </Button>
      </DialogFooter>
    </form>
  );
}
