'use client';

import { format, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight, Repeat, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAttendanceAction, useHolidays } from '@/hooks/use-attendance';
import { createHoliday, deleteHoliday } from '@/lib/actions/attendance.actions';

import { errorMessage } from './attendance-format';

/** Admin: list / add / delete org holidays (modules/attendance.md §7). */
export function HolidayManagerDialog({
  open,
  onOpenChange,
  initialYear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialYear: number;
}) {
  const [year, setYear] = useState(initialYear);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [recurring, setRecurring] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const holidays = useHolidays(year, open);
  const create = useAttendanceAction(createHoliday);
  const remove = useAttendanceAction(deleteHoliday);

  useEffect(() => {
    if (open) {
      setYear(initialYear);
      setFormError(null);
    }
  }, [open, initialYear]);

  async function add() {
    setFormError(null);
    if (name.trim().length < 2) return setFormError('Name must be at least 2 characters');
    if (!date) return setFormError('Pick a date');
    try {
      await create.mutateAsync({ name: name.trim(), date, isRecurringYearly: recurring });
      toast.success('Holiday added');
      setName('');
      setDate('');
      setRecurring(false);
    } catch (e) {
      setFormError(errorMessage(e, 'Could not add holiday'));
    }
  }

  async function onDelete(id: string, label: string) {
    try {
      await remove.mutateAsync(id);
      toast.success(`Removed ${label}`);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not delete holiday'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Holidays</DialogTitle>
          <DialogDescription>
            Holidays show in blue on every calendar and are never counted as absences.
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <FormField label="Name" htmlFor="hol-name">
            <Input id="hol-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Independence Day" />
          </FormField>
          <FormField label="Date" htmlFor="hol-date">
            <Input id="hol-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <div className="flex items-center gap-2">
            <Checkbox id="hol-rec" checked={recurring} onCheckedChange={(v) => setRecurring(v === true)} />
            <Label htmlFor="hol-rec" className="font-normal">
              Repeats every year
            </Label>
          </div>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Adding…' : 'Add holiday'}
          </Button>
          {formError ? (
            <p className="text-sm text-destructive sm:col-span-2" role="alert">
              {formError}
            </p>
          ) : null}
        </form>

        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" aria-label="Previous year" onClick={() => setYear((y) => y - 1)}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="font-medium tabular-nums">{year}</span>
          <Button variant="ghost" size="icon" aria-label="Next year" onClick={() => setYear((y) => y + 1)}>
            <ChevronRight className="size-4" />
          </Button>
        </div>

        <div className="max-h-72 overflow-y-auto">
          {holidays.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : holidays.error ? (
            <p className="text-sm text-destructive">{errorMessage(holidays.error, 'Could not load')}</p>
          ) : (holidays.data?.length ?? 0) === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No holidays in {year}.</p>
          ) : (
            <ul className="divide-y">
              {holidays.data?.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div>
                    <p className="font-medium">{h.name}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      {h.isRecurringYearly
                        ? `${format(parseISO(h.date), 'MMMM d')} every year (since ${h.date.slice(0, 4)})`
                        : format(parseISO(h.date), 'EEE, MMM d, yyyy')}
                      {h.isRecurringYearly ? <Repeat className="size-3" /> : null}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${h.name}`}
                    disabled={remove.isPending}
                    onClick={() => void onDelete(h.id, h.name)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
