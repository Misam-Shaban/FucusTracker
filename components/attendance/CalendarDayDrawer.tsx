'use client';

import { format, parseISO } from 'date-fns';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useAttendanceAction, useAwayEntries } from '@/hooks/use-attendance';
import { correctAttendance } from '@/lib/actions/attendance.actions';
import { formatDuration } from '@/lib/time';
import { CORRECTABLE_STATUSES } from '@/lib/validations/attendance';
import type { AttendanceCalendar, CalendarDay } from '@/types/attendance';

import { AttendanceStatusBadge, AwayTypeBadge } from './AttendanceBadges';
import {
  ATTENDANCE_STATUS_LABELS,
  errorMessage,
  formatTimeInTz,
  isoToLocalInput,
  localInputToIso,
} from './attendance-format';

type CorrectableStatus = (typeof CORRECTABLE_STATUSES)[number];

/** Day detail: clock times, worked, away entries; Correct button for Manager (team) / Admin. */
export function CalendarDayDrawer({
  day,
  user,
  canCorrect,
  onOpenChange,
}: {
  /** null = closed. */
  day: CalendarDay | null;
  user: AttendanceCalendar['user'] | null;
  canCorrect: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={day !== null && user !== null} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md">
        {day && user ? (
          <DrawerBody key={day.date} day={day} user={user} canCorrect={canCorrect} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function DrawerBody({
  day,
  user,
  canCorrect,
}: {
  day: CalendarDay;
  user: AttendanceCalendar['user'];
  canCorrect: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const tz = user.timezone;
  const r = day.record;
  const away = useAwayEntries({ date: day.date, userId: user.id });
  const isFuture = day.status === null && !r;

  const rows: [string, string][] = [
    ['Clock in', formatTimeInTz(r?.clockInAt ?? null, tz)],
    ['Clock out', formatTimeInTz(r?.clockOutAt ?? null, tz)],
    ['Worked (net of lunch)', r?.clockOutAt ? formatDuration(r.totalWorkedSeconds) : '—'],
    ['Late by', r?.lateMinutes ? `${r.lateMinutes} min` : '—'],
    ['Left early by', r?.earlyMinutes ? `${r.earlyMinutes} min` : '—'],
  ];

  return (
    <>
      <SheetHeader>
        <SheetTitle>{format(parseISO(day.date), 'EEEE, MMMM d, yyyy')}</SheetTitle>
        <SheetDescription>
          {user.name} · {tz}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-6 overflow-y-auto p-6">
        <div className="flex flex-wrap items-center gap-2">
          <AttendanceStatusBadge status={day.status} />
          {day.holiday ? <span className="text-sm text-muted-foreground">{day.holiday.name}</span> : null}
          {!r && day.status === 'absent' ? (
            <span className="text-xs text-muted-foreground">(computed — no record)</span>
          ) : null}
        </div>

        {editing ? (
          <CorrectionForm day={day} user={user} onDone={() => setEditing(false)} />
        ) : (
          <>
            <dl className="space-y-2 text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            {r?.notes ? (
              <p className="rounded-md bg-muted/50 p-3 text-sm">
                <span className="text-muted-foreground">Notes: </span>
                {r.notes === 'auto' ? 'Finalized automatically' : r.notes}
              </p>
            ) : null}
            {r?.correctedBy ? (
              <p className="text-xs text-muted-foreground">
                Corrected by {r.correctedByName ?? 'a manager'}
              </p>
            ) : null}
          </>
        )}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Away time</h3>
          {away.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : away.error ? (
            <p className="text-sm text-destructive">{errorMessage(away.error, 'Could not load')}</p>
          ) : (away.data?.items.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No away time.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {away.data?.items.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <AwayTypeBadge kind={a.kind} />
                    <span className="font-mono tabular-nums">
                      {formatTimeInTz(a.startTime, tz)}–{formatTimeInTz(a.endTime, tz)}
                    </span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {formatDuration(a.durationSeconds)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {canCorrect && !editing && !isFuture ? (
        <SheetFooter>
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil className="size-4" /> Correct
          </Button>
        </SheetFooter>
      ) : null}
    </>
  );
}

function CorrectionForm({
  day,
  user,
  onDone,
}: {
  day: CalendarDay;
  user: AttendanceCalendar['user'];
  onDone: () => void;
}) {
  const tz = user.timezone;
  const r = day.record;
  const initialStatus: CorrectableStatus =
    r && r.status !== 'weekend' ? r.status : day.status === 'holiday' ? 'holiday' : 'present';
  // Empty day → prefill office-ish start so the date part is already right.
  const [clockIn, setClockIn] = useState(isoToLocalInput(r?.clockInAt ?? null, tz) || `${day.date}T09:00`);
  const [clockOutValue, setClockOut] = useState(isoToLocalInput(r?.clockOutAt ?? null, tz));
  const [status, setStatus] = useState<CorrectableStatus>(initialStatus);
  const [notes, setNotes] = useState(r?.notes && r.notes !== 'auto' ? r.notes : '');
  const [formError, setFormError] = useState<string | null>(null);
  const save = useAttendanceAction(correctAttendance);

  async function submit() {
    setFormError(null);
    const clockInAt = status === 'absent' ? null : localInputToIso(clockIn, tz);
    const clockOutAt = status === 'absent' ? null : localInputToIso(clockOutValue, tz);
    try {
      await save.mutateAsync({
        userId: user.id,
        date: day.date,
        clockInAt,
        clockOutAt,
        status,
        notes: notes.trim() || undefined,
      });
      toast.success('Attendance corrected');
      onDone();
    } catch (e) {
      setFormError(errorMessage(e, 'Could not save'));
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="text-xs text-muted-foreground">Times are in {tz}. Worked hours are recomputed.</p>
      <FormField label="Status" htmlFor="corr-status">
        <Select value={status} onValueChange={(v) => setStatus(v as CorrectableStatus)}>
          <SelectTrigger id="corr-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CORRECTABLE_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {ATTENDANCE_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      {status !== 'absent' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Clock in" htmlFor="corr-in">
            <Input id="corr-in" type="datetime-local" value={clockIn} onChange={(e) => setClockIn(e.target.value)} />
          </FormField>
          <FormField label="Clock out" htmlFor="corr-out" hint="Optional">
            <Input
              id="corr-out"
              type="datetime-local"
              value={clockOutValue}
              onChange={(e) => setClockOut(e.target.value)}
            />
          </FormField>
        </div>
      ) : null}
      <FormField label="Notes" htmlFor="corr-notes" hint="Visible on the record and in the audit log">
        <Textarea id="corr-notes" rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </FormField>
      {formError ? (
        <p className="text-sm text-destructive" role="alert">
          {formError}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={save.isPending} onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save correction'}
        </Button>
      </div>
    </form>
  );
}
