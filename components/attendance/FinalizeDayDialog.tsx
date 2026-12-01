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
import { useAttendanceAction } from '@/hooks/use-attendance';
import { finalizeDay } from '@/lib/actions/attendance.actions';

import { errorMessage } from './attendance-format';

/**
 * Admin: run end-of-day finalization by hand (v1; cron in v2). Marks absences
 * and auto clock-outs. Idempotent, so running a day twice is harmless.
 */
export function FinalizeDayDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [date, setDate] = useState('');
  const run = useAttendanceAction(finalizeDay);

  useEffect(() => {
    if (open) setDate('');
  }, [open]);

  async function submit() {
    try {
      const res = await run.mutateAsync(date ? { date } : {});
      toast.success(
        `Finalized ${res.date}: ${res.markedAbsent} absent, ${res.autoClockedOut} auto clock-out` +
          (res.skipped ? `, ${res.skipped} skipped (day not over yet)` : ''),
      );
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not finalize'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !run.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Finalize a day</DialogTitle>
          <DialogDescription>
            For every active user: no clock-in on a working day → marked absent; clocked in but
            never out → clocked out at office end. Holidays and non-working days are skipped.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <FormField label="Date" htmlFor="fin-date" hint="Leave empty for yesterday (org timezone)">
            <Input id="fin-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={run.isPending} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={run.isPending}>
              {run.isPending ? 'Running…' : 'Finalize'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
