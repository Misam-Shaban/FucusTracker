'use client';

import { CheckCircle2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useTimesheetAction } from '@/hooks/use-timesheet';
import { bulkApproveTimesheets } from '@/lib/actions/timesheet.actions';
import { formatDuration } from '@/lib/time';
import { MAX_BULK_APPROVE } from '@/lib/validations/timesheet';
import type { ApprovalQueueItem } from '@/types/timesheet';

import { personName } from './approval-format';
import { ApproveConfirmDialog } from './ApproveConfirmDialog';

/** Sticky bar shown while ≥1 row is selected; confirms, then bulk-approves (max 50). */
export function BulkApproveBar({
  selectedItems,
  onClear,
  onDone,
}: {
  selectedItems: ApprovalQueueItem[];
  onClear: () => void;
  /** Called with the IDs that failed so they can stay selected. */
  onDone: (failedIds: string[]) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const bulk = useTimesheetAction(bulkApproveTimesheets);
  const count = selectedItems.length;
  if (count === 0) return null;

  const tooMany = count > MAX_BULK_APPROVE;
  const totalSeconds = selectedItems.reduce((sum, i) => sum + i.totalSeconds, 0);
  const people = new Set(selectedItems.map((i) => i.userId)).size;

  async function approve() {
    try {
      const res = await bulk.mutateAsync({ timesheetIds: selectedItems.map((i) => i.timesheetId) });
      setConfirming(false);
      if (res.failed.length === 0) {
        toast.success(`Approved ${res.approved.length} timesheet${res.approved.length === 1 ? '' : 's'}`);
      } else {
        const byId = new Map(selectedItems.map((i) => [i.timesheetId, i]));
        const details = res.failed
          .slice(0, 3)
          .map((f) => {
            const item = byId.get(f.id);
            return `${item ? personName(item) : 'Timesheet'}: ${f.reason}`;
          })
          .join('\n');
        const more = res.failed.length > 3 ? `\n…and ${res.failed.length - 3} more` : '';
        (res.approved.length > 0 ? toast.warning : toast.error)(
          `Approved ${res.approved.length}, ${res.failed.length} failed`,
          { description: details + more },
        );
      }
      onDone(res.failed.map((f) => f.id));
    } catch (error) {
      setConfirming(false);
      toast.error(error instanceof Error ? error.message : 'Bulk approve failed');
    }
  }

  return (
    <>
      <div
        role="region"
        aria-label="Bulk actions"
        className="sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-lg border bg-background/95 p-3 shadow-sm backdrop-blur"
      >
        <span className="text-sm font-medium">
          {count} selected
          <span className="ml-2 font-normal text-muted-foreground tabular-nums">
            · {formatDuration(totalSeconds)}
          </span>
        </span>
        {tooMany ? (
          <span className="text-sm text-destructive">Max {MAX_BULK_APPROVE} at a time</span>
        ) : null}
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" size="sm" onClick={onClear} disabled={bulk.isPending}>
            <X aria-hidden />
            Clear
          </Button>
          <Button size="sm" onClick={() => setConfirming(true)} disabled={tooMany || bulk.isPending}>
            <CheckCircle2 aria-hidden />
            Approve selected
          </Button>
        </div>
      </div>
      <ApproveConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Approve ${count} timesheet${count === 1 ? '' : 's'}?`}
        confirmLabel={`Approve ${count}`}
        pending={bulk.isPending}
        onConfirm={() => void approve()}
        summary={
          <p>
            {count} week{count === 1 ? '' : 's'} from {people} {people === 1 ? 'person' : 'people'},{' '}
            {formatDuration(totalSeconds)} in total. Each employee will be notified. Any that changed
            status in the meantime are skipped.
          </p>
        }
      />
    </>
  );
}
