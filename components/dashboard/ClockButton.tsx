'use client';

import { LogIn, LogOut } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useAttendanceAction } from '@/hooks/use-attendance';
import { clockIn, clockOut } from '@/lib/actions/attendance.actions';

/** Clock In / Clock Out quick action. Hidden once the day is closed. */
export function ClockButton({
  clockedIn,
  clockedOut,
  size = 'sm',
}: {
  clockedIn: boolean;
  clockedOut: boolean;
  size?: 'sm' | 'default';
}) {
  const doIn = useAttendanceAction(clockIn);
  const doOut = useAttendanceAction(clockOut);
  if (clockedOut) return null;
  const pending = doIn.isPending || doOut.isPending;

  const run = async () => {
    try {
      if (clockedIn) {
        await doOut.mutateAsync(undefined);
        toast.success('Clocked out');
      } else {
        await doIn.mutateAsync(undefined);
        toast.success('Clocked in');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update attendance');
    }
  };

  return (
    <Button size={size} variant={clockedIn ? 'outline' : 'default'} disabled={pending} onClick={() => void run()}>
      {clockedIn ? <LogOut className="size-4" /> : <LogIn className="size-4" />}
      {clockedIn ? 'Clock out' : 'Clock in'}
    </Button>
  );
}
