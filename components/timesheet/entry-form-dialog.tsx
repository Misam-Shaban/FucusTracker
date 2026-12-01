'use client';

import { formatInTimeZone } from 'date-fns-tz';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { ColorDot } from '@/components/projects/ProjectBadges';
import { Button } from '@/components/ui/button';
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
import { useProjects } from '@/hooks/use-projects';
import { useTimesheetAction } from '@/hooks/use-timesheet';
import {
  convertIdleEntry,
  createTimeEntry,
  updateTimeEntry,
} from '@/lib/actions/time-entry.actions';
import { formatDuration } from '@/lib/time';
import { buildEntryPayload, type EntryFormValues } from '@/lib/timesheet';
import { cn } from '@/lib/utils';
import { timeEntrySchema, type TimeEntryInput } from '@/lib/validations/time-entry';
import type { TimeEntryItem } from '@/types/timesheet';

const NO_PROJECT = '__none__';

export type EntryDialogMode =
  | { kind: 'create'; projectId?: string | null; entryDate: string }
  | { kind: 'edit'; entry: TimeEntryItem }
  | { kind: 'convert'; entry: TimeEntryItem };

const TITLES = {
  create: ['Add time entry', 'Log time with a start/end time or a duration.'],
  edit: ['Edit time entry', 'Changes update this week’s totals.'],
  convert: ['Convert away time', 'Assign this away time to a project so it counts as work.'],
} as const;

function defaultsFor(mode: EntryDialogMode, tz: string): EntryFormValues {
  if (mode.kind === 'create') {
    return {
      projectId: mode.projectId ?? '',
      entryDate: mode.entryDate,
      timeMode: 'range',
      start: '09:00',
      end: '10:00',
      duration: '',
      description: '',
      isBillable: false,
    };
  }
  const e = mode.entry;
  const hhmm = (iso: string | null) => (iso ? formatInTimeZone(new Date(iso), tz, 'HH:mm') : '');
  return {
    projectId: e.projectId ?? '',
    entryDate: e.entryDate,
    timeMode: e.startTime ? 'range' : 'duration',
    start: hhmm(e.startTime),
    end: hhmm(e.endTime),
    duration: e.startTime ? '' : formatDuration(e.durationSeconds),
    description: e.description,
    isBillable: e.isBillable,
  };
}

/** Manual entry add / edit, and idle → project conversion (modules/timesheet.md §7.4, §8.6). */
export function EntryFormDialog({
  mode,
  onClose,
  tz,
  today,
}: {
  /** null = closed. */
  mode: EntryDialogMode | null;
  onClose: () => void;
  /** Entry owner's IANA timezone — wall-clock times are interpreted in it. */
  tz: string;
  today: string;
}) {
  // The form reports dirtiness here so every close path (X, Esc, outside click,
  // Cancel) can confirm before discarding unsaved changes.
  const dirtyRef = useRef(false);
  const requestClose = () => {
    if (dirtyRef.current && !window.confirm('Discard unsaved changes?')) return;
    dirtyRef.current = false;
    onClose();
  };
  const saved = () => {
    dirtyRef.current = false;
    onClose();
  };
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !open && requestClose()}>
      {mode ? (
        <EntryFormContent
          key={keyOf(mode)}
          mode={mode}
          dirtyRef={dirtyRef}
          onCancel={requestClose}
          onSaved={saved}
          tz={tz}
          today={today}
        />
      ) : null}
    </Dialog>
  );
}

const keyOf = (m: EntryDialogMode) =>
  m.kind === 'create' ? `create-${m.entryDate}-${m.projectId ?? ''}` : `${m.kind}-${m.entry.id}`;

function EntryFormContent({
  mode,
  dirtyRef,
  onCancel,
  onSaved,
  tz,
  today,
}: {
  mode: EntryDialogMode;
  dirtyRef: MutableRefObject<boolean>;
  onCancel: () => void;
  onSaved: () => void;
  tz: string;
  today: string;
}) {
  const { data: projects } = useProjects();
  const form = useForm<EntryFormValues>({ defaultValues: defaultsFor(mode, tz) });
  const { errors, isDirty, isSubmitting } = form.formState;
  const timeMode = form.watch('timeMode');
  const projectId = form.watch('projectId');

  const create = useTimesheetAction(createTimeEntry);
  const update = useTimesheetAction((v: { id: string; input: TimeEntryInput }) =>
    updateTimeEntry(v.id, v.input),
  );
  const convert = useTimesheetAction((v: { id: string; input: TimeEntryInput }) =>
    convertIdleEntry(v.id, v.input),
  );

  const currentProjectId = mode.kind === 'create' ? null : mode.entry.projectId;
  const options = useMemo(
    () => (projects ?? []).filter((p) => p.status === 'active' || p.id === currentProjectId),
    [projects, currentProjectId],
  );

  // New entries inherit the project's billable default when the project changes.
  useEffect(() => {
    if (mode.kind !== 'create' || !projectId) return;
    const p = projects?.find((x) => x.id === projectId);
    if (p) form.setValue('isBillable', p.isBillableDefault);
  }, [mode.kind, projectId, projects, form]);

  useEffect(() => {
    dirtyRef.current = isDirty;
  }, [isDirty, dirtyRef]);

  const onSubmit = form.handleSubmit(async (values) => {
    if (mode.kind === 'convert' && !values.projectId) {
      form.setError('projectId', { message: 'Choose a project' });
      return;
    }
    const built = buildEntryPayload(values, tz);
    if (!built.ok) {
      form.setError(built.field, { message: built.message });
      return;
    }
    // Same schema the server enforces — surface errors inline before the round-trip.
    const parsed = timeEntrySchema.safeParse(built.payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = issue?.path[0] === 'endTime' ? 'end' : issue?.path[0] === 'startTime' ? 'start' : 'duration';
      form.setError(field, { message: issue?.message ?? 'Invalid entry' });
      return;
    }

    try {
      if (mode.kind === 'create') await create.mutateAsync(built.payload);
      else if (mode.kind === 'edit') await update.mutateAsync({ id: mode.entry.id, input: built.payload });
      else await convert.mutateAsync({ id: mode.entry.id, input: built.payload });
      toast.success(
        mode.kind === 'create' ? 'Entry added' : mode.kind === 'edit' ? 'Entry updated' : 'Away time converted',
      );
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the entry');
    }
  });

  const [title, description] = TITLES[mode.kind];

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <FormField label="Project" error={errors.projectId?.message} className="sm:col-span-2">
          <Controller
            control={form.control}
            name="projectId"
            render={({ field }) => (
              <Select
                value={field.value || NO_PROJECT}
                onValueChange={(v) => field.onChange(v === NO_PROJECT ? '' : v)}
              >
                <SelectTrigger aria-label="Project">
                  <SelectValue placeholder="Select a project" />
                </SelectTrigger>
                <SelectContent>
                  {mode.kind !== 'convert' ? <SelectItem value={NO_PROJECT}>No project</SelectItem> : null}
                  {options.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      <span className="flex items-center gap-2">
                        <ColorDot color={p.color} />
                        {p.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>

        <FormField label="Date" htmlFor="entry-date" error={errors.entryDate?.message}>
          <Input
            id="entry-date"
            type="date"
            max={today}
            {...form.register('entryDate', { required: 'Pick a date' })}
          />
        </FormField>

        <FormField label="Time as">
          <Controller
            control={form.control}
            name="timeMode"
            render={({ field }) => (
              <div className="grid h-9 grid-cols-2 rounded-md border p-0.5" role="radiogroup" aria-label="Time as">
                {(['range', 'duration'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={field.value === m}
                    onClick={() => field.onChange(m)}
                    className={cn(
                      'rounded text-sm transition-colors',
                      field.value === m ? 'bg-secondary font-medium' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {m === 'range' ? 'Start / end' : 'Duration'}
                  </button>
                ))}
              </div>
            )}
          />
        </FormField>

        {timeMode === 'range' ? (
          <>
            <FormField label="Start" htmlFor="entry-start" error={errors.start?.message}>
              <Input id="entry-start" type="time" {...form.register('start')} />
            </FormField>
            <FormField
              label="End"
              htmlFor="entry-end"
              error={errors.end?.message}
              hint="Earlier than start = ends next day"
            >
              <Input id="entry-end" type="time" {...form.register('end')} />
            </FormField>
          </>
        ) : (
          <FormField
            label="Duration"
            htmlFor="entry-duration"
            error={errors.duration?.message}
            hint="e.g. 1:30, 1h 30m or 1.5"
            className="sm:col-span-2"
          >
            <Input id="entry-duration" placeholder="1:30" {...form.register('duration')} />
          </FormField>
        )}

        <FormField
          label="Description"
          htmlFor="entry-desc"
          error={errors.description?.message}
          className="sm:col-span-2"
        >
          <Textarea
            id="entry-desc"
            rows={3}
            maxLength={500}
            placeholder="What did you work on?"
            {...form.register('description')}
          />
        </FormField>

        <FormField label="Billable">
          <Controller
            control={form.control}
            name="isBillable"
            render={({ field }) => (
              <div className="flex h-9 items-center">
                <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Billable" />
              </div>
            )}
          />
        </FormField>

        <DialogFooter className="sm:col-span-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : mode.kind === 'convert' ? 'Convert' : 'Save'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
