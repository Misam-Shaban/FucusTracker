'use client';

import { CheckCircle2, Eye, MoreHorizontal, XCircle } from 'lucide-react';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { OvertimeBadge } from '@/components/timesheet/overtime-badge';
import { StatusBadge } from '@/components/timesheet/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDuration } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { ApprovalQueueItem } from '@/types/timesheet';

import { formatDateTime, personName, weekRangeLabel } from './approval-format';
import { UserAvatar } from './UserAvatar';
import { TableRowsSkeleton } from '@/components/layout/page-skeletons';

/** Only submitted rows the viewer may approve can be selected for bulk approve. */
export function isSelectable(item: ApprovalQueueItem): boolean {
  return item.status === 'submitted' && item.canApprove;
}

const COLS = 8;

export function ApprovalsTable({
  items,
  isLoading,
  error,
  emptyMessage,
  selected,
  onSelectedChange,
  onOpen,
  onApprove,
  onReject,
}: {
  items: ApprovalQueueItem[];
  isLoading: boolean;
  error: Error | null;
  emptyMessage: string;
  selected: ReadonlySet<string>;
  onSelectedChange: (next: Set<string>) => void;
  onOpen: (item: ApprovalQueueItem) => void;
  onApprove: (item: ApprovalQueueItem) => void;
  onReject: (item: ApprovalQueueItem) => void;
}) {
  const timeZone = useUserTimeZone();
  const selectable = items.filter(isSelectable);
  const allSelected = selectable.length > 0 && selectable.every((i) => selected.has(i.timesheetId));
  const someSelected = selectable.some((i) => selected.has(i.timesheetId));

  function toggleAll(checked: boolean) {
    const next = new Set(selected);
    for (const i of selectable) {
      if (checked) next.add(i.timesheetId);
      else next.delete(i.timesheetId);
    }
    onSelectedChange(next);
  }

  function toggle(id: string, checked: boolean) {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    onSelectedChange(next);
  }

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table className="min-w-[760px]">
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              <Checkbox
                aria-label="Select all approvable timesheets on this page"
                disabled={selectable.length === 0}
                checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                onCheckedChange={(c) => toggleAll(c === true)}
              />
            </TableHead>
            <TableHead>Employee</TableHead>
            <TableHead>Week</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="hidden text-right md:table-cell">Entries</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden lg:table-cell">Submitted</TableHead>
            <TableHead className="w-12">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableRowsSkeleton cols={8} />
          ) : error ? (
            <MessageRow className="text-destructive">{error.message}</MessageRow>
          ) : items.length === 0 ? (
            <MessageRow>{emptyMessage}</MessageRow>
          ) : (
            items.map((item) => {
              const name = personName(item);
              const canAct = isSelectable(item);
              return (
                <TableRow
                  key={item.timesheetId}
                  data-state={selected.has(item.timesheetId) ? 'selected' : undefined}
                  className="cursor-pointer"
                  onClick={() => onOpen(item)}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select ${name}, week of ${item.weekStartDate}`}
                      disabled={!canAct}
                      title={
                        item.status === 'submitted' && !item.canApprove
                          ? 'Approval by Admin required'
                          : undefined
                      }
                      checked={selected.has(item.timesheetId)}
                      onCheckedChange={(c) => toggle(item.timesheetId, c === true)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <UserAvatar name={item.fullName} email={item.email} src={item.avatarUrl} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{name}</div>
                        {!item.isActive ? (
                          <div className="text-xs text-muted-foreground">Deactivated</div>
                        ) : null}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{weekRangeLabel(item.weekStartDate)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <OvertimeBadge
                        totalSeconds={item.totalSeconds}
                        weeklyCapacityHours={item.weeklyCapacityHours}
                      />
                      <span className="font-medium tabular-nums">{formatDuration(item.totalSeconds)}</span>
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {item.entryCount}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={item.status} />
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-sm text-muted-foreground lg:table-cell">
                    {formatDateTime(item.submittedAt, timeZone)}
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => onOpen(item)}>
                          <Eye aria-hidden />
                          Review
                        </DropdownMenuItem>
                        {item.status === 'submitted' ? (
                          <>
                            <DropdownMenuItem disabled={!canAct} onSelect={() => onApprove(item)}>
                              <CheckCircle2 aria-hidden />
                              {canAct ? 'Approve' : 'Approval by Admin required'}
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={!canAct} onSelect={() => onReject(item)}>
                              <XCircle aria-hidden />
                              Reject
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function MessageRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={COLS} className={cn('py-12 text-center text-sm text-muted-foreground', className)}>
        {children}
      </TableCell>
    </TableRow>
  );
}
