'use client';

import { LockOpen } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useTimesheetAction } from '@/hooks/use-timesheet';
import { unlockTimesheet } from '@/lib/actions/timesheet.actions';

/** Unlock a submitted/approved week back to draft, with confirm + optional reason. */
export function UnlockButton({
  timesheetId,
  name,
  disabled,
  onUnlocked,
}: {
  timesheetId: string;
  name: string;
  disabled?: boolean;
  onUnlocked?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const unlock = useTimesheetAction(unlockTimesheet);

  async function confirm() {
    try {
      await unlock.mutateAsync({ timesheetId, reason: reason.trim() || undefined });
      toast.success(`Unlocked ${name}'s timesheet`);
      setOpen(false);
      setReason('');
      onUnlocked?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not unlock');
    }
  }

  return (
    <>
      <Button variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        <LockOpen aria-hidden />
        Unlock
      </Button>
      <AlertDialog open={open} onOpenChange={(o) => !unlock.isPending && setOpen(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unlock {name}&apos;s timesheet?</AlertDialogTitle>
            <AlertDialogDescription>
              The week goes back to draft so it can be edited and resubmitted. {name} will be
              notified.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="unlock-reason">
              Reason <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="unlock-reason"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Employee reported a missing day"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlock.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={unlock.isPending}
              onClick={(e) => {
                e.preventDefault();
                void confirm();
              }}
            >
              {unlock.isPending ? 'Unlocking…' : 'Unlock'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
