'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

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
import { Textarea } from '@/components/ui/textarea';
import { useAttendanceAction } from '@/hooks/use-attendance';
import { addAwayEntry } from '@/lib/actions/attendance.actions';
import type { AwayReason } from '@/lib/db/schema';
import { AWAY_REASON_LABELS, AWAY_REASON_VALUES } from '@/lib/validations/attendance';

import { errorMessage, localInputToIso } from './attendance-format';

/** Add a manual away entry (break / meeting / personal / other). Times in `tz`. */
export function AwayEntryDialog({
  open,
  onOpenChange,
  userId,
  userName,
  tz,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** undefined = self. */
  userId?: string;
  userName?: string;
  tz: string;
  defaultDate: string;
}) {
  const [date, setDate] = useState(defaultDate);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState<AwayReason>('break');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const add = useAttendanceAction(addAwayEntry);

  useEffect(() => {
    if (open) {
      setDate(defaultDate);
      setStart('');
      setEnd('');
      setReason('break');
      setNotes('');
      setFormError(null);
    }
  }, [open, defaultDate]);

  async function submit() {
    setFormError(null);
    if (!date || !start || !end) return setFormError('Date, start and end are required');
    const startTime = localInputToIso(`${date}T${start}`, tz);
    const endTime = localInputToIso(`${date}T${end}`, tz);
    if (!startTime || !endTime) return setFormError('Invalid time');
    if (endTime <= startTime) return setFormError('End must be after start');
    try {
      await add.mutateAsync({
        userId,
        entryDate: date,
        startTime,
        endTime,
        reason,
        notes: notes.trim() || undefined,
      });
      toast.success('Away time added');
      onOpenChange(false);
    } catch (e) {
      setFormError(errorMessage(e, 'Could not add away time'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !add.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add away time</DialogTitle>
          <DialogDescription>
            {userName ? `For ${userName}. ` : null}Times are in {userName ? 'their' : 'your'} local time.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <FormField label="Date" htmlFor="away-date">
            <Input id="away-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Start" htmlFor="away-start">
              <Input id="away-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            </FormField>
            <FormField label="End" htmlFor="away-end">
              <Input id="away-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Reason" htmlFor="away-reason">
            <Select value={reason} onValueChange={(v) => setReason(v as AwayReason)}>
              <SelectTrigger id="away-reason">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AWAY_REASON_VALUES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {AWAY_REASON_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Notes" htmlFor="away-notes" hint="Optional, max 200 characters">
            <Textarea id="away-notes" rows={2} maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormField>
          {formError ? (
            <p className="text-sm text-destructive" role="alert">
              {formError}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={add.isPending} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? 'Saving…' : 'Add'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
