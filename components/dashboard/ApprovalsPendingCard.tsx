import { format, parseISO } from 'date-fns';
import Link from 'next/link';

import { Button } from '@/components/ui/button';

/** "5 timesheets awaiting approval" + the weeks they belong to + Review. */
export function ApprovalsPendingCard({
  pending,
}: {
  pending: { count: number; weekStarts: string[] };
}) {
  if (pending.count === 0) {
    return <p className="py-2 text-sm text-muted-foreground">No timesheets awaiting approval.</p>;
  }
  const weeks = pending.weekStarts.slice(0, 3);
  return (
    <div className="space-y-3">
      <p className="text-sm">
        <span className="text-2xl font-semibold tabular-nums">{pending.count}</span>{' '}
        {pending.count === 1 ? 'timesheet' : 'timesheets'} awaiting approval
      </p>
      <p className="text-xs text-muted-foreground">
        Weeks of {weeks.map((w) => format(parseISO(w), 'd MMM')).join(', ')}
        {pending.weekStarts.length > weeks.length ? ` +${pending.weekStarts.length - weeks.length} more` : ''}
      </p>
      <Button asChild size="sm">
        <Link href="/team/timesheet-approvals">Review</Link>
      </Button>
    </div>
  );
}
