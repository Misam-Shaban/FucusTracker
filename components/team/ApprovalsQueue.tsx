'use client';

import { X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTimesheetAction } from '@/hooks/use-timesheet';
import { useApprovalQueue } from '@/hooks/use-timesheet-approvals';
import { displayName, useUsers } from '@/hooks/use-users';
import { approveTimesheet } from '@/lib/actions/timesheet.actions';
import { formatDuration } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { ApprovalQueueStatus } from '@/lib/validations/timesheet';
import { getWeekStartForDateKey, isDateKey } from '@/lib/week';
import type { ApprovalQueueItem } from '@/types/timesheet';

import { personName, weekRangeLabel } from './approval-format';
import { ApprovalDetailDrawer } from './ApprovalDetailDrawer';
import { ApprovalHistoryTab } from './ApprovalHistoryTab';
import { ApprovalsTable, isSelectable } from './ApprovalsTable';
import { ApproveConfirmDialog } from './ApproveConfirmDialog';
import { BulkApproveBar } from './BulkApproveBar';
import { Pagination } from './Pagination';
import { RejectDialog } from './RejectDialog';

type Tab = ApprovalQueueStatus | 'history';

const TABS: { value: Tab; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
  { value: 'history', label: 'History' },
];

const EMPTY: Record<ApprovalQueueStatus, string> = {
  pending: "You're all caught up — no timesheets are waiting for approval.",
  approved: 'No approved timesheets match these filters.',
  rejected: 'No rejected timesheets match these filters.',
  all: 'No submitted timesheets match these filters yet.',
};

const ALL_USERS = '__all__';

/**
 * Approvals queue (modules/team-timesheet-approvals.md §6): status tabs, week +
 * employee filters, bulk approve, review drawer. Polls every 30s.
 */
export function ApprovalsQueue({ initialWeek }: { initialWeek?: string }) {
  const [tab, setTab] = useState<Tab>('pending');
  const [page, setPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [weekStart, setWeekStart] = useState<string | undefined>(initialWeek);
  const [userId, setUserId] = useState<string | undefined>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drawerItem, setDrawerItem] = useState<ApprovalQueueItem | null>(null);
  const [rejectItem, setRejectItem] = useState<ApprovalQueueItem | null>(null);
  const [approveItem, setApproveItem] = useState<ApprovalQueueItem | null>(null);

  const status: ApprovalQueueStatus = tab === 'history' ? 'pending' : tab;
  const queue = useApprovalQueue({ status, weekStart, userId, page });
  // Same key as the Pending tab's query (deduped), so the badge stays live on every tab.
  const pending = useApprovalQueue({ status: 'pending', weekStart, userId, page: 1 });
  const users = useUsers();
  const approve = useTimesheetAction(approveTimesheet);

  // New filter/page → start a fresh selection.
  useEffect(() => setSelected(new Set()), [tab, page, weekStart, userId]);

  const items = useMemo(() => queue.data?.items ?? [], [queue.data]);
  // Rows that stopped being approvable (e.g. approved in another tab) drop out on the next poll.
  const selectedItems = useMemo(
    () => items.filter((i) => selected.has(i.timesheetId) && isSelectable(i)),
    [items, selected],
  );

  function changeTab(next: Tab) {
    setTab(next);
    setPage(1);
  }

  async function approveOne(item: ApprovalQueueItem) {
    try {
      await approve.mutateAsync({ timesheetId: item.timesheetId });
      toast.success(`Approved ${personName(item)}'s timesheet`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not approve');
    } finally {
      setApproveItem(null);
    }
  }

  const pendingCount = pending.data?.total;
  const memberOptions = (users.data ?? []).slice().sort((a, b) => displayName(a).localeCompare(displayName(b)));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div role="tablist" aria-label="Timesheet status" className="inline-flex w-fit flex-wrap rounded-lg bg-muted p-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => changeTab(t.value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                tab === t.value
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
              {t.value === 'pending' && pendingCount ? (
                <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
                  {pendingCount}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {tab !== 'history' ? (
          <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
            <div className="flex items-center gap-1">
              <Input
                type="date"
                aria-label="Filter by week (any day of the week)"
                className="w-40"
                value={weekStart ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  setWeekStart(v && isDateKey(v) ? getWeekStartForDateKey(v) : undefined);
                  setPage(1);
                }}
              />
              {weekStart ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Clear week filter"
                  onClick={() => {
                    setWeekStart(undefined);
                    setPage(1);
                  }}
                >
                  <X />
                </Button>
              ) : null}
            </div>
            <Select
              value={userId ?? ALL_USERS}
              onValueChange={(v) => {
                setUserId(v === ALL_USERS ? undefined : v);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-48" aria-label="Filter by employee">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_USERS}>All employees</SelectItem>
                {memberOptions.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {displayName(u)}
                    {u.isActive ? '' : ' (inactive)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {weekStart && tab !== 'history' ? (
        <p className="text-sm text-muted-foreground">Week of {weekRangeLabel(weekStart)}</p>
      ) : null}

      {tab === 'history' ? (
        <ApprovalHistoryTab page={historyPage} onPageChange={setHistoryPage} />
      ) : (
        <>
          <BulkApproveBar
            selectedItems={selectedItems}
            onClear={() => setSelected(new Set())}
            onDone={(failedIds) => setSelected(new Set(failedIds))}
          />
          <ApprovalsTable
            items={items}
            isLoading={queue.isLoading}
            error={queue.error}
            emptyMessage={
              weekStart || userId ? 'No timesheets match these filters.' : EMPTY[status]
            }
            selected={selected}
            onSelectedChange={setSelected}
            onOpen={setDrawerItem}
            onApprove={setApproveItem}
            onReject={setRejectItem}
          />
          {queue.data ? (
            <Pagination
              page={queue.data.page}
              pageSize={queue.data.pageSize}
              total={queue.data.total}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}

      <ApprovalDetailDrawer
        item={drawerItem}
        onOpenChange={(open) => !open && setDrawerItem(null)}
        onReject={(item) => {
          setDrawerItem(null);
          setRejectItem(item);
        }}
      />
      <RejectDialog
        target={
          rejectItem
            ? {
                timesheetId: rejectItem.timesheetId,
                name: personName(rejectItem),
                weekStartDate: rejectItem.weekStartDate,
              }
            : null
        }
        onOpenChange={(open) => !open && setRejectItem(null)}
      />
      <ApproveConfirmDialog
        open={approveItem !== null}
        onOpenChange={(open) => !open && setApproveItem(null)}
        title={approveItem ? `Approve ${personName(approveItem)}'s timesheet?` : 'Approve timesheet?'}
        pending={approve.isPending}
        onConfirm={() => approveItem && void approveOne(approveItem)}
        summary={
          approveItem ? (
            <p>
              Week of {weekRangeLabel(approveItem.weekStartDate)} ·{' '}
              {formatDuration(approveItem.totalSeconds)} · {approveItem.entryCount} entries.{' '}
              {personName(approveItem)} will be notified.
            </p>
          ) : null
        }
      />
    </div>
  );
}
