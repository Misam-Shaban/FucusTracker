'use client';

import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { OvertimeBadge } from '@/components/timesheet/overtime-badge';
import { StatusBadge } from '@/components/timesheet/status-badge';
import { TimesheetWeekGrid } from '@/components/timesheet/timesheet-week-grid';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useMemberEntries, useMemberTimesheet } from '@/hooks/use-timesheet-approvals';
import { useTimesheetAction } from '@/hooks/use-timesheet';
import { approveTimesheet } from '@/lib/actions/timesheet.actions';
import { formatDuration } from '@/lib/time';
import { buildWeekGrid } from '@/lib/timesheet';
import type { ApprovalQueueItem } from '@/types/timesheet';

import { formatDateTime, personName, weekRangeLabel } from './approval-format';
import { ApproveConfirmDialog } from './ApproveConfirmDialog';
import { UnlockButton } from './UnlockButton';
import { UserAvatar } from './UserAvatar';

/**
 * Read-only week review (reuses TimesheetWeekGrid) + Approve / Reject / Unlock.
 * Status and permissions come from the live summary, not the (possibly stale) queue row.
 */
export function ApprovalDetailDrawer({
  item,
  onOpenChange,
  onReject,
}: {
  /** null = closed. */
  item: ApprovalQueueItem | null;
  onOpenChange: (open: boolean) => void;
  onReject: (item: ApprovalQueueItem) => void;
}) {
  return (
    <Sheet open={item !== null} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined}>
        {item ? (
          <DrawerBody item={item} onClose={() => onOpenChange(false)} onReject={onReject} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function DrawerBody({
  item,
  onClose,
  onReject,
}: {
  item: ApprovalQueueItem;
  onClose: () => void;
  onReject: (item: ApprovalQueueItem) => void;
}) {
  const timeZone = useUserTimeZone();
  const summary = useMemberTimesheet(item.userId, item.weekStartDate);
  const entries = useMemberEntries(item.userId, item.weekStartDate);
  const approve = useTimesheetAction(approveTimesheet);
  const [confirming, setConfirming] = useState(false);

  const grid = useMemo(
    () => buildWeekGrid(entries.data ?? [], item.weekStartDate),
    [entries.data, item.weekStartDate],
  );
  const name = personName(item);
  const s = summary.data;
  const status = s?.status ?? item.status;
  const capacity = s?.weeklyCapacityHours ?? item.weeklyCapacityHours;
  const totalSeconds = s?.totalSeconds ?? item.totalSeconds;
  const canReview = (s?.permissions.canApprove ?? item.canApprove) && Boolean(s);
  const error = summary.error ?? entries.error;

  async function onApprove() {
    try {
      await approve.mutateAsync({ timesheetId: item.timesheetId });
      toast.success(`Approved ${name}'s timesheet`);
      setConfirming(false);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not approve');
      setConfirming(false);
    }
  }

  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-3">
          <UserAvatar name={item.fullName} email={item.email} src={item.avatarUrl} className="size-10" />
          <div className="min-w-0">
            <SheetTitle className="truncate">{name}</SheetTitle>
            <SheetDescription>Week of {weekRangeLabel(item.weekStartDate)}</SheetDescription>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2 text-sm">
          <StatusBadge status={status} />
          <OvertimeBadge totalSeconds={totalSeconds} weeklyCapacityHours={capacity} />
          {!item.isActive ? (
            <span className="text-xs text-muted-foreground">(deactivated)</span>
          ) : null}
          <span className="ml-auto tabular-nums text-muted-foreground">
            <span className="font-medium text-foreground">{formatDuration(totalSeconds)}</span> /{' '}
            {capacity}h capacity
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground sm:grid-cols-3">
          <div>
            <dt className="inline">Submitted: </dt>
            <dd className="inline">{formatDateTime(s?.submittedAt ?? item.submittedAt, timeZone)}</dd>
          </div>
          {status === 'approved' ? (
            <div>
              <dt className="inline">Approved: </dt>
              <dd className="inline">{formatDateTime(s?.approvedAt ?? item.approvedAt, timeZone)}</dd>
            </div>
          ) : null}
          <div>
            <dt className="inline">Entries: </dt>
            <dd className="inline">{s?.entryCount ?? item.entryCount}</dd>
          </div>
        </dl>
        {status === 'rejected' && (s?.rejectionReason ?? item.rejectionReason) ? (
          <p className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            Rejected: {s?.rejectionReason ?? item.rejectionReason}
          </p>
        ) : null}
      </SheetHeader>

      <div className="flex-1 overflow-y-auto p-6">
        {error ? (
          <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive" role="alert">
            {error.message}
          </p>
        ) : summary.isLoading || entries.isLoading ? (
          <div className="h-64 animate-pulse rounded-md border bg-muted/40" aria-busy />
        ) : (
          <TimesheetWeekGrid
            grid={grid}
            today=""
            canEdit={false}
            readOnly
            weeklyCapacityHours={capacity}
          />
        )}
      </div>

      <SheetFooter>
        {!canReview && s ? (
          <Button disabled variant="outline" className="mr-auto">
            <ShieldAlert aria-hidden />
            Approval by Admin required
          </Button>
        ) : null}
        {status === 'submitted' || status === 'approved' ? (
          <UnlockButton
            timesheetId={item.timesheetId}
            name={name}
            disabled={!canReview}
            onUnlocked={onClose}
          />
        ) : null}
        {status === 'submitted' ? (
          <>
            <Button variant="destructive" disabled={!canReview} onClick={() => onReject(item)}>
              <XCircle aria-hidden />
              Reject
            </Button>
            <Button disabled={!canReview} onClick={() => setConfirming(true)}>
              <CheckCircle2 aria-hidden />
              Approve
            </Button>
          </>
        ) : null}
      </SheetFooter>

      <ApproveConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Approve ${name}'s timesheet?`}
        pending={approve.isPending}
        onConfirm={() => void onApprove()}
        summary={
          <p>
            Week of {weekRangeLabel(item.weekStartDate)} · {formatDuration(totalSeconds)}. {name}{' '}
            will be notified. You can unlock it later if needed.
          </p>
        }
      />
    </>
  );
}
