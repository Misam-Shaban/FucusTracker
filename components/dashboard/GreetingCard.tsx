'use client';

import { formatInTimeZone } from 'date-fns-tz';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { TIME_FORMAT } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { DashboardUser, MyClockStatus } from '@/types/dashboard';

function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function firstName(u: DashboardUser): string {
  return u.fullName?.trim().split(/\s+/)[0] || u.email.split('@')[0] || 'there';
}

/** "Good morning, Ali" + today's date (user timezone) + clock status + quick actions. */
export function GreetingCard({
  user,
  status,
  actions,
}: {
  user: DashboardUser;
  status: MyClockStatus;
  actions?: ReactNode;
}) {
  const now = new Date();
  const hour = Number(formatInTimeZone(now, user.timezone, 'H'));
  const label = status.clockedOut
    ? 'Clocked out'
    : status.clockedIn
      ? `Clocked in since ${formatInTimeZone(new Date(status.clockInAt!), user.timezone, TIME_FORMAT)}`
      : 'Not clocked in';

  return (
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {greeting(hour)}, {firstName(user)}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{formatInTimeZone(now, user.timezone, 'EEEE, d MMMM yyyy')}</span>
          <Badge
            variant="outline"
            className={cn(
              'gap-1.5 font-medium',
              status.clockedIn && !status.clockedOut && 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300',
            )}
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                status.clockedIn && !status.clockedOut ? 'bg-emerald-500' : 'bg-muted-foreground/50',
              )}
              aria-hidden
            />
            {label}
          </Badge>
        </div>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </Card>
  );
}

export function GreetingCardSkeleton() {
  return (
    <Card className="space-y-2 p-5" aria-busy>
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-4 w-48" />
    </Card>
  );
}
