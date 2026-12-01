'use client';

import { format, parseISO } from 'date-fns';
import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAttendanceAction, useAwayEntries } from '@/hooks/use-attendance';
import { deleteAwayEntry } from '@/lib/actions/attendance.actions';
import type { Role } from '@/lib/db/schema';
import { formatDuration } from '@/lib/time';
import { cn } from '@/lib/utils';
import {
  AWAY_REASON_LABELS,
  AWAY_REASON_VALUES,
  MAX_AWAY_RANGE_DAYS,
} from '@/lib/validations/attendance';
import { addDaysToDateKey } from '@/lib/week';
import type { AwayItem } from '@/types/attendance';

import { AwayEntryDialog } from './AwayEntryDialog';
import { AwayTypeBadge } from './AttendanceBadges';
import { UserSelector } from './UserSelector';
import { errorMessage, formatTimeInTz } from './attendance-format';

type KindFilter = 'all' | AwayItem['kind'];
const ALL = 'all';

/**
 * Away time: auto idle (from the Desktop Agent, gray) + manual entries (blue)
 * with date-range / type / reason filters (modules/attendance.md §4.3).
 */
export function AwayTimeTable({
  viewer,
  today,
}: {
  viewer: { id: string; role: Role; timezone: string };
  today: string;
}) {
  const [userId, setUserId] = useState<string | undefined>();
  const [from, setFrom] = useState(addDaysToDateKey(today, -6));
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState<KindFilter>('all');
  const [reason, setReason] = useState<string>(ALL);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<AwayItem | null>(null);

  const rangeError =
    from > to
      ? '“From” must be on or before “To”'
      : (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > MAX_AWAY_RANGE_DAYS
        ? `Pick at most ${MAX_AWAY_RANGE_DAYS} days`
        : null;
  const { data, isLoading, error } = useAwayEntries({ from, to, userId }, !rangeError && Boolean(from && to));
  const remove = useAttendanceAction(deleteAwayEntry);
  const tz = data?.timezone ?? viewer.timezone;

  const items = useMemo(
    () =>
      (data?.items ?? []).filter(
        (i) =>
          (kind === 'all' || i.kind === kind) &&
          (reason === ALL || (i.kind === 'manual' && i.reason === reason)),
      ),
    [data, kind, reason],
  );
  const shownTotal = items.reduce((s, i) => s + i.durationSeconds, 0);

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success('Away entry deleted');
      setDeleting(null);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not delete'));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="away-from">From</Label>
          <Input id="away-from" type="date" className="w-40" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="away-to">To</Label>
          <Input id="away-to" type="date" className="w-40" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="away-kind">Type</Label>
          <Select value={kind} onValueChange={(v) => setKind(v as KindFilter)}>
            <SelectTrigger id="away-kind" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="manual">Manual</SelectItem>
              <SelectItem value="idle">Auto idle</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="away-reason-filter">Reason</Label>
          <Select value={reason} onValueChange={setReason}>
            <SelectTrigger id="away-reason-filter" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All reasons</SelectItem>
              {AWAY_REASON_VALUES.map((r) => (
                <SelectItem key={r} value={r}>
                  {AWAY_REASON_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {viewer.role !== 'employee' ? (
          <div className="space-y-1.5">
            <Label>Person</Label>
            <UserSelector selfId={viewer.id} value={userId} onChange={setUserId} />
          </div>
        ) : null}
        <Button className="ml-auto" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Add away time
        </Button>
      </div>

      {rangeError ? <p className="text-sm text-destructive">{rangeError}</p> : null}

      {data ? (
        <p className="text-sm text-muted-foreground">
          Manual <span className="font-medium text-foreground">{formatDuration(data.totals.manualSeconds)}</span> ·
          Auto idle <span className="font-medium text-foreground">{formatDuration(data.totals.idleSeconds)}</span> ·
          Showing <span className="font-medium text-foreground">{formatDuration(shownTotal)}</span> ({items.length}{' '}
          {items.length === 1 ? 'entry' : 'entries'}) · times in {tz}
        </p>
      ) : null}

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Time</TableHead>
              <TableHead className="text-right">Duration</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Notes</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : error ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-destructive">
                  {errorMessage(error, 'Could not load away time')}
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  No away time in this range.
                </TableCell>
              </TableRow>
            ) : (
              items.map((i) => (
                <TableRow
                  key={`${i.kind}-${i.id}`}
                  className={cn(i.kind === 'idle' ? 'text-muted-foreground' : 'bg-sky-50/40 dark:bg-sky-950/10')}
                >
                  <TableCell className="whitespace-nowrap">{format(parseISO(i.entryDate), 'EEE, MMM d')}</TableCell>
                  <TableCell>
                    <AwayTypeBadge kind={i.kind} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums">
                    {formatTimeInTz(i.startTime, tz)}–{formatTimeInTz(i.endTime, tz)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatDuration(i.durationSeconds)}</TableCell>
                  <TableCell>{i.reason ? AWAY_REASON_LABELS[i.reason] : '—'}</TableCell>
                  <TableCell className="max-w-xs truncate" title={i.notes ?? undefined}>
                    {i.notes ?? '—'}
                  </TableCell>
                  <TableCell>
                    {i.canDelete ? (
                      <Button variant="ghost" size="icon" aria-label="Delete away entry" onClick={() => setDeleting(i)}>
                        <Trash2 className="size-4" />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <AwayEntryDialog
        open={adding}
        onOpenChange={setAdding}
        userId={userId}
        tz={tz}
        defaultDate={today}
      />

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && !remove.isPending && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete away entry?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? `${format(parseISO(deleting.entryDate), 'MMM d')} · ${formatTimeInTz(deleting.startTime, tz)}–${formatTimeInTz(deleting.endTime, tz)} · ${formatDuration(deleting.durationSeconds)}`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {remove.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
