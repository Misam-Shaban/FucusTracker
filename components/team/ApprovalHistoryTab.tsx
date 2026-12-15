'use client';

import { CheckCircle2, LockOpen, XCircle } from 'lucide-react';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { useApprovalHistory } from '@/hooks/use-timesheet-approvals';
import type { ApprovalHistoryAction } from '@/types/timesheet';

import { formatDateTime, personName, weekRangeLabel } from './approval-format';
import { Pagination } from './Pagination';
import { UserAvatar } from './UserAvatar';
import { TableSkeleton } from '@/components/layout/page-skeletons';

const ACTION_META: Record<
  ApprovalHistoryAction,
  { label: string; icon: typeof CheckCircle2; className: string }
> = {
  approved: { label: 'approved', icon: CheckCircle2, className: 'text-emerald-600 dark:text-emerald-400' },
  rejected: { label: 'rejected', icon: XCircle, className: 'text-red-600 dark:text-red-400' },
  unlocked: { label: 'unlocked', icon: LockOpen, className: 'text-sky-600 dark:text-sky-400' },
};

/** Past approve / reject / unlock decisions, newest first. */
export function ApprovalHistoryTab({
  page,
  onPageChange,
}: {
  page: number;
  onPageChange: (page: number) => void;
}) {
  const timeZone = useUserTimeZone();
  const { data, isLoading, error } = useApprovalHistory(page);

  if (isLoading) return <TableSkeleton rows={5} cols={3} />;
  if (error) return <p className="py-12 text-center text-sm text-destructive">{error.message}</p>;
  if (!data || data.items.length === 0) {
    return (
      <p className="rounded-lg border py-12 text-center text-sm text-muted-foreground">
        No approval decisions yet.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <ol className="divide-y rounded-lg border">
        {data.items.map((h) => {
          const meta = ACTION_META[h.action];
          const Icon = meta.icon;
          return (
            <li key={h.id} className="flex items-start gap-3 p-3">
              <Icon className={`mt-1 size-4 shrink-0 ${meta.className}`} aria-hidden />
              <UserAvatar name={h.fullName} email={h.email} src={h.avatarUrl} className="size-7" />
              <div className="min-w-0 flex-1 text-sm">
                <p>
                  <span className="font-medium">{h.actorName ?? 'Someone'}</span> {meta.label}{' '}
                  <span className="font-medium">{personName(h)}</span>&apos;s timesheet for{' '}
                  {weekRangeLabel(h.weekStartDate)}
                </p>
                {h.reason ? <p className="text-muted-foreground">“{h.reason}”</p> : null}
              </div>
              <time dateTime={h.createdAt} className="shrink-0 text-xs text-muted-foreground">
                {formatDateTime(h.createdAt, timeZone)}
              </time>
            </li>
          );
        })}
      </ol>
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPageChange={onPageChange} />
    </div>
  );
}
