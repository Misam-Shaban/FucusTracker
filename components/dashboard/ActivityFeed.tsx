import { CheckCircle2, LockOpen, Send, ShieldCheck, UserPlus, type LucideIcon } from 'lucide-react';
import Link from 'next/link';

import { timeAgo } from '@/components/notifications/notification-format';
import type { ActivityFeedItem } from '@/types/dashboard';

import { EmptyHint } from './DashboardCard';

const ICONS: Record<string, LucideIcon> = {
  timesheet_submitted: Send,
  timesheet_approved: CheckCircle2,
  user_joined: UserPlus,
  'user.role_change': ShieldCheck,
  'timesheet.unlock': LockOpen,
};

/** Last 10 org events: joins, submissions, approvals, role changes, unlocks. */
export function ActivityFeed({ items }: { items: ActivityFeedItem[] }) {
  if (items.length === 0) return <EmptyHint>No recent activity.</EmptyHint>;
  return (
    <ol className="space-y-3">
      {items.map((a) => {
        const Icon = ICONS[a.type] ?? Send;
        const text = <span className="text-sm leading-snug">{a.description}</span>;
        return (
          <li key={a.id} className="flex items-start gap-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              {a.link ? (
                <Link href={a.link} className="hover:underline">
                  {text}
                </Link>
              ) : (
                text
              )}
              <p className="text-xs text-muted-foreground">
                <time dateTime={a.createdAt}>{timeAgo(a.createdAt)}</time>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
