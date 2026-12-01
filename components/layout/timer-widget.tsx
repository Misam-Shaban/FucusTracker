'use client';

import { Play, Square } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { ColorDot } from '@/components/projects/ProjectBadges';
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
import { useProjects } from '@/hooks/use-projects';
import { useActiveTimer, useTimesheetAction } from '@/hooks/use-timesheet';
import { startTimer, stopTimer } from '@/lib/actions/timer.actions';
import { formatClock, formatDuration, secondsBetween } from '@/lib/time';
import type { ActiveTimer } from '@/types/timesheet';

/**
 * Header timer (modules/timesheet.md §8.2). The running entry lives on the
 * server; elapsed time is computed client-side from its start_time, so a reload
 * or another tab shows the same timer (polled every 30s).
 */
export function TimerWidget() {
  const { data: timer, isLoading } = useActiveTimer();
  const [starting, setStarting] = useState(false);

  if (isLoading) {
    return <div className="h-9 w-28 animate-pulse rounded-md border bg-muted/40" aria-hidden />;
  }

  return (
    <>
      {timer ? (
        <RunningTimer timer={timer} />
      ) : (
        <div className="flex items-center gap-2 rounded-md border px-2 py-1">
          <span className="font-mono text-sm tabular-nums text-muted-foreground">{formatClock(0)}</span>
          <Button
            size="icon"
            variant="ghost"
            className="size-7"
            aria-label="Start timer"
            onClick={() => setStarting(true)}
          >
            <Play className="size-4" />
          </Button>
        </div>
      )}
      <StartTimerDialog open={starting} onOpenChange={setStarting} />
    </>
  );
}

function useElapsed(startTime: string): number {
  const start = useMemo(() => new Date(startTime), [startTime]);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [start]);
  return secondsBetween(start, now);
}

function RunningTimer({ timer }: { timer: ActiveTimer }) {
  const elapsed = useElapsed(timer.startTime);
  const stop = useTimesheetAction(stopTimer);
  const [tooShort, setTooShort] = useState<number | null>(null);

  const finish = async (short: 'ask' | 'keep' | 'discard') => {
    try {
      const result = await stop.mutateAsync({ short });
      if (result.outcome === 'too_short') {
        setTooShort(result.durationSeconds);
        return;
      }
      setTooShort(null);
      if (result.outcome === 'discarded') toast('Timer discarded');
      else toast.success(`Saved ${formatDuration(result.durationSeconds)}`);
    } catch (error) {
      setTooShort(null);
      toast.error(error instanceof Error ? error.message : 'Could not stop the timer');
    }
  };

  const label = timer.projectName ?? 'No project';
  return (
    <>
      <div
        className="flex items-center gap-2 rounded-md border border-primary/40 bg-primary/5 px-2 py-1"
        title={timer.description ? `${label} — ${timer.description}` : label}
      >
        <ColorDot color={timer.projectColor ?? '#94a3b8'} />
        <span className="hidden max-w-[10rem] truncate text-sm sm:inline">{label}</span>
        <span className="font-mono text-sm tabular-nums" aria-live="off">
          {formatClock(elapsed)}
        </span>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 text-destructive hover:text-destructive"
          aria-label="Stop timer"
          disabled={stop.isPending}
          onClick={() => void finish('ask')}
        >
          <Square className="size-4 fill-current" />
        </Button>
      </div>

      <AlertDialog open={tooShort !== null} onOpenChange={(open) => !open && setTooShort(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Very short timer</AlertDialogTitle>
            <AlertDialogDescription>
              This timer ran for only {tooShort ?? 0} seconds. Keep it as an entry or discard it?
              {' '}Close this to keep the timer running.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={stop.isPending}>Keep running</AlertDialogCancel>
            <Button variant="outline" disabled={stop.isPending} onClick={() => void finish('keep')}>
              Save anyway
            </Button>
            <AlertDialogAction
              disabled={stop.isPending}
              onClick={(e) => {
                e.preventDefault();
                void finish('discard');
              }}
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function StartTimerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: projects } = useProjects();
  const active = useMemo(() => (projects ?? []).filter((p) => p.status === 'active'), [projects]);
  const start = useTimesheetAction(startTimer);
  const [projectId, setProjectId] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!open) return;
    setProjectId('');
    setDescription('');
  }, [open]);

  const onStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      toast.error('Choose a project');
      return;
    }
    try {
      await start.mutateAsync({ projectId, description });
      toast.success('Timer started');
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not start the timer');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Start timer</DialogTitle>
          <DialogDescription>The entry is saved when you stop the timer.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onStart} className="space-y-4" noValidate>
          <FormField label="Project">
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger aria-label="Project">
                <SelectValue placeholder={active.length ? 'Select a project' : 'No active projects'} />
              </SelectTrigger>
              <SelectContent>
                {active.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <span className="flex items-center gap-2">
                      <ColorDot color={p.color} />
                      {p.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Description" htmlFor="timer-desc">
            <Input
              id="timer-desc"
              maxLength={500}
              placeholder="What are you working on?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={start.isPending || !projectId}>
              <Play className="size-4" />
              {start.isPending ? 'Starting…' : 'Start'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
