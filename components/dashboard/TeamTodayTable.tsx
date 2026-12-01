import { formatTimeInTz } from '@/components/attendance/attendance-format';
import { UserAvatar } from '@/components/team/UserAvatar';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { TeamMemberStatus, TeamTodayRow } from '@/types/dashboard';

import { EmptyHint } from './DashboardCard';

const STATUS: Record<TeamMemberStatus, { label: string; dot: string }> = {
  clocked_in: { label: 'Clocked in', dot: 'bg-emerald-500' },
  clocked_out: { label: 'Clocked out', dot: 'bg-slate-400' },
  absent: { label: 'Absent', dot: 'bg-red-500' },
  off: { label: 'Off today', dot: 'bg-muted-foreground/40' },
};

export function TeamStatusBadge({ status, late }: { status: TeamMemberStatus; late: boolean }) {
  const s = STATUS[status];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge variant="outline" className="gap-1.5 font-normal">
        <span className={cn('size-1.5 rounded-full', s.dot)} aria-hidden />
        {s.label}
      </Badge>
      {late ? (
        <Badge variant="outline" className="border-amber-300 font-normal text-amber-700 dark:border-amber-800 dark:text-amber-300">
          Late
        </Badge>
      ) : null}
    </span>
  );
}

/** Each team member's status for their local today + hours worked so far. */
export function TeamTodayTable({ rows }: { rows: TeamTodayRow[] }) {
  if (rows.length === 0) return <EmptyHint>No team members assigned.</EmptyHint>;
  return (
    <div className="-mx-4 overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Member</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Clock in</TableHead>
            <TableHead className="pr-4 text-right">Hours</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.userId}>
              <TableCell className="pl-4">
                <div className="flex items-center gap-2">
                  <UserAvatar name={r.fullName} email={r.email} src={r.avatarUrl} className="size-7" />
                  <span className="truncate">{r.fullName ?? r.email}</span>
                </div>
              </TableCell>
              <TableCell>
                <TeamStatusBadge status={r.status} late={r.isLate} />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatTimeInTz(r.clockInAt, r.timezone)}
              </TableCell>
              <TableCell className="pr-4 text-right tabular-nums">{r.hoursToday.toFixed(1)}h</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
