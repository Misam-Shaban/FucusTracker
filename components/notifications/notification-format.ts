import { formatDistanceToNowStrict } from 'date-fns';
import {
  Bell,
  CalendarCheck,
  CheckCircle2,
  FolderPlus,
  KeyRound,
  LockOpen,
  Send,
  UserPlus,
  XCircle,
  type LucideIcon,
} from 'lucide-react';

import type { NotificationType } from '@/lib/db/schema';

/** Display helpers for notifications. */

export const NOTIFICATION_ICONS: Record<NotificationType, LucideIcon> = {
  timesheet_submitted: Send,
  timesheet_approved: CheckCircle2,
  timesheet_rejected: XCircle,
  timesheet_unlocked: LockOpen,
  user_invited: UserPlus,
  user_joined: UserPlus,
  attendance_corrected: CalendarCheck,
  project_member_added: FolderPlus,
  agent_key_generated: KeyRound,
};

export const NOTIFICATION_ICON_STYLES: Partial<Record<NotificationType, string>> = {
  timesheet_approved: 'text-emerald-600 dark:text-emerald-400',
  timesheet_rejected: 'text-destructive',
  timesheet_submitted: 'text-primary',
};

export function notificationIcon(type: NotificationType): LucideIcon {
  return NOTIFICATION_ICONS[type] ?? Bell;
}

/** "5 minutes ago". */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (now.getTime() - d.getTime() < 45_000) return 'just now';
  return formatDistanceToNowStrict(d, { addSuffix: true });
}

/** "3" / "99+". */
export function badgeCount(n: number): string {
  return n > 99 ? '99+' : String(n);
}
