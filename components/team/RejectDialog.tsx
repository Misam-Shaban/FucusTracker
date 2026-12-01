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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useTimesheetAction } from '@/hooks/use-timesheet';
import { rejectTimesheet } from '@/lib/actions/timesheet.actions';
import {
  REJECTION_REASON_LABELS,
  REJECTION_REASONS,
  type RejectionReason,
} from '@/lib/validations/timesheet';

import { weekRangeLabel } from './approval-format';

const NOTE_MAX = 300;

/** Reject with a predefined reason + optional note (required for "Other"). */
export function RejectDialog({
  target,
  onOpenChange,
  onRejected,
}: {
  /** null = closed. */
  target: { timesheetId: string; name: string; weekStartDate: string } | null;
  onOpenChange: (open: boolean) => void;
  onRejected?: () => void;
}) {
  const [reason, setReason] = useState<RejectionReason | ''>('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const reject = useTimesheetAction(rejectTimesheet);

  useEffect(() => {
    if (target) {
      setReason('');
      setNote('');
      setTouched(false);
    }
  }, [target]);

  const noteRequired = reason === 'other';
  const reasonError = touched && !reason ? 'Choose a reason' : null;
  const noteError =
    touched && noteRequired && note.trim().length === 0
      ? 'Note is required for "Other" reason'
      : note.length > NOTE_MAX
        ? `Max ${NOTE_MAX} characters`
        : null;

  async function submit() {
    setTouched(true);
    if (!target || !reason || (noteRequired && !note.trim()) || note.length > NOTE_MAX) return;
    try {
      await reject.mutateAsync({
        timesheetId: target.timesheetId,
        reason,
        note: note.trim() || undefined,
      });
      toast.success(`Rejected ${target.name}'s timesheet`);
      onOpenChange(false);
      onRejected?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not reject');
    }
  }

  return (
    <Dialog open={target !== null} onOpenChange={(o) => !reject.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reject timesheet</DialogTitle>
          <DialogDescription>
            {target ? `${target.name} · ${weekRangeLabel(target.weekStartDate)}. ` : null}
            They will be notified and can edit and resubmit.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="reject-reason">Reason</Label>
            <Select value={reason} onValueChange={(v) => setReason(v as RejectionReason)}>
              <SelectTrigger id="reject-reason" aria-invalid={Boolean(reasonError)}>
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {REJECTION_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {REJECTION_REASON_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {reasonError ? <p className="text-sm text-destructive">{reasonError}</p> : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="reject-note">
              Note{' '}
              <span className="font-normal text-muted-foreground">
                {noteRequired ? '(required)' : '(optional)'}
              </span>
            </Label>
            <Textarea
              id="reject-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={NOTE_MAX + 50}
              placeholder="What should they fix?"
              aria-invalid={Boolean(noteError)}
            />
            <div className="flex justify-between text-xs">
              <span className="text-destructive">{noteError}</span>
              <span className="text-muted-foreground tabular-nums">
                {note.length}/{NOTE_MAX}
              </span>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={reject.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={reject.isPending}>
              {reject.isPending ? 'Rejecting…' : 'Reject'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
