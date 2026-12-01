'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Controller, useForm, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { toast } from 'sonner';

import { UserAvatar } from '@/components/team/UserAvatar';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { displayName, useUsers } from '@/hooks/use-users';
import { createProject, updateProject } from '@/lib/actions/project.actions';
import { PROJECT_STATUSES } from '@/lib/db/schema/projects';
import { qk } from '@/lib/query-keys';
import {
  projectSchema,
  updateProjectSchema,
  type ProjectInput,
  type UpdateProjectInput,
} from '@/lib/validations/project';
import type { ProjectListItem } from '@/types/team';

import { PROJECT_STATUS_LABELS } from './ProjectBadges';

type EditableProject = Pick<
  ProjectListItem,
  'id' | 'name' | 'code' | 'description' | 'color' | 'isBillableDefault' | 'budgetHours' | 'status'
>;

const blank = (v: unknown) => typeof v === 'string' && v.trim() === '';
const toUndefined = (v: unknown) => (blank(v) ? undefined : v);
const toNull = (v: unknown) => (blank(v) ? null : v);
const upper = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : v);
const toNumberOr = (empty: null | undefined) => (v: unknown) =>
  blank(v) || v === undefined || v === null ? empty : Number(v);

/** Create (with initial members) or edit a project (shadcn dialog + react-hook-form). */
export function ProjectFormDialog({
  open,
  onOpenChange,
  project,
  actorId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present → edit mode. */
  project?: EditableProject;
  actorId: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{project ? 'Edit project' : 'New project'}</DialogTitle>
          <DialogDescription>
            {project
              ? 'Changes apply to new time entries immediately.'
              : 'You will be added as the project lead.'}
          </DialogDescription>
        </DialogHeader>
        {project ? (
          <EditProjectForm project={project} onDone={() => onOpenChange(false)} />
        ) : (
          <CreateProjectForm actorId={actorId} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SharedFields({
  register,
  control,
  errors,
  emptyAs,
}: {
  register: UseFormRegister<ProjectInput & UpdateProjectInput>;
  control: Control<ProjectInput & UpdateProjectInput>;
  errors: FieldErrors<ProjectInput & UpdateProjectInput>;
  emptyAs: 'undefined' | 'null';
}) {
  const empty = emptyAs === 'null' ? toNull : toUndefined;
  return (
    <>
      <FormField label="Name" htmlFor="project-name" error={errors.name?.message} className="sm:col-span-2">
        <Input id="project-name" {...register('name')} />
      </FormField>
      <FormField label="Code" htmlFor="project-code" error={errors.code?.message} hint="2–8 chars, e.g. MOB">
        <Input
          id="project-code"
          className="font-mono uppercase"
          maxLength={8}
          {...register('code', { setValueAs: (v: unknown) => empty(upper(v)) })}
        />
      </FormField>
      <FormField label="Color" htmlFor="project-color" error={errors.color?.message}>
        <Input id="project-color" type="color" className="h-9 w-full p-1" {...register('color')} />
      </FormField>
      <FormField
        label="Description"
        htmlFor="project-desc"
        error={errors.description?.message}
        className="sm:col-span-2"
      >
        <Textarea id="project-desc" rows={3} {...register('description', { setValueAs: empty })} />
      </FormField>
      <FormField label="Budget (hours)" htmlFor="project-budget" error={errors.budgetHours?.message}>
        <Input
          id="project-budget"
          type="number"
          min={1}
          step={1}
          placeholder="No budget"
          {...register('budgetHours', {
            setValueAs: toNumberOr(emptyAs === 'null' ? null : undefined),
          })}
        />
      </FormField>
      <FormField label="Billable by default" error={errors.isBillableDefault?.message}>
        <Controller
          control={control}
          name="isBillableDefault"
          render={({ field }) => (
            <div className="flex h-9 items-center">
              <Switch
                checked={field.value ?? false}
                onCheckedChange={field.onChange}
                aria-label="Billable by default"
              />
            </div>
          )}
        />
      </FormField>
    </>
  );
}

function CreateProjectForm({ actorId, onDone }: { actorId: string; onDone: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: users } = useUsers();
  const candidates = (users ?? []).filter((u) => u.isActive && u.id !== actorId);

  const form = useForm({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      name: '',
      code: undefined,
      description: undefined,
      color: '#3b82f6',
      isBillableDefault: false,
      budgetHours: undefined,
      memberIds: [],
    },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    const result = await createProject(values);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('Project created');
    await queryClient.invalidateQueries({ queryKey: qk.projects() });
    onDone();
    router.push(`/track/projects/${result.data.id}`);
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <SharedFields
        register={form.register as UseFormRegister<ProjectInput & UpdateProjectInput>}
        control={form.control as unknown as Control<ProjectInput & UpdateProjectInput>}
        errors={errors}
        emptyAs="undefined"
      />
      <FormField label="Members" error={errors.memberIds?.message} className="sm:col-span-2">
        <Controller
          control={form.control}
          name="memberIds"
          render={({ field }) =>
            candidates.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No teammates available — add members later from the project page.
              </p>
            ) : (
              <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
                {candidates.map((u) => {
                  const selected = field.value ?? [];
                  const checked = selected.includes(u.id);
                  return (
                    <li key={u.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-accent">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(c) =>
                            field.onChange(c ? [...selected, u.id] : selected.filter((id) => id !== u.id))
                          }
                        />
                        <UserAvatar name={u.fullName} email={u.email} src={u.avatarUrl} className="size-6" />
                        <span className="truncate">{displayName(u)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )
          }
        />
      </FormField>
      <DialogFooter className="sm:col-span-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Creating…' : 'Create project'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function EditProjectForm({ project, onDone }: { project: EditableProject; onDone: () => void }) {
  const queryClient = useQueryClient();
  const form = useForm({
    resolver: zodResolver(updateProjectSchema),
    defaultValues: {
      name: project.name,
      code: project.code,
      description: project.description,
      color: project.color,
      isBillableDefault: project.isBillableDefault,
      budgetHours: project.budgetHours,
      status: project.status,
    },
  });
  const { errors, isSubmitting, dirtyFields } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    const changed = Object.fromEntries(
      Object.entries(values).filter(([k]) => dirtyFields[k as keyof typeof dirtyFields]),
    );
    const result = await updateProject(project.id, changed);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('Project updated');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.projects() }),
      queryClient.invalidateQueries({ queryKey: qk.project(project.id) }),
    ]);
    onDone();
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <SharedFields
        register={form.register as UseFormRegister<ProjectInput & UpdateProjectInput>}
        control={form.control as unknown as Control<ProjectInput & UpdateProjectInput>}
        errors={errors}
        emptyAs="null"
      />
      <FormField label="Status" error={errors.status?.message} className="sm:col-span-2">
        <Controller
          control={form.control}
          name="status"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROJECT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {PROJECT_STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
