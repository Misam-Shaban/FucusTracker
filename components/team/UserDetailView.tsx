'use client';

import { format, parseISO } from 'date-fns';
import { ArrowLeft, Mail, Phone } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { displayName, managerOptions, useUserDetail, useUsers } from '@/hooks/use-users';
import { formatDuration } from '@/lib/time';
import { formatIsoInTZ } from '@/lib/week';

import { DeactivateUserDialog } from './DeactivateUserDialog';
import { EditUserDialog } from './EditUserDialog';
import { UserAvatar } from './UserAvatar';
import { UserRoleBadge, UserStatusBadge } from './UserBadges';
import { DetailPageSkeleton } from '@/components/layout/page-skeletons';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Profile card + stats (UserProfileCard / UserStatsSection in the module doc). */
export function UserDetailView({ userId, actorId }: { userId: string; actorId: string }) {
  const { data: user, isLoading, error } = useUserDetail(userId);
  const isAdmin = user?.permissions.canEditAdmin ?? false;
  const { data: all } = useUsers(isAdmin);
  const [editOpen, setEditOpen] = useState(false);
  const [toggleOpen, setToggleOpen] = useState(false);

  if (isLoading) return <DetailPageSkeleton label="Loading profile…" />;
  if (error || !user) {
    return <p className="text-sm text-destructive">{error?.message ?? 'User not found'}</p>;
  }

  const capacitySeconds = user.weeklyCapacityHours * 3600;
  const pct = capacitySeconds > 0 ? Math.min(100, (user.stats.thisWeekSeconds / capacitySeconds) * 100) : 0;

  return (
    <div className="space-y-6">
      <Link
        href="/team/users"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Users
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-4">
          <UserAvatar name={user.fullName} email={user.email} src={user.avatarUrl} className="size-16 text-lg" />
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">{displayName(user)}</h1>
            <p className="text-sm text-muted-foreground">
              {[user.designation, user.department].filter(Boolean).join(' · ') || 'No title set'}
            </p>
            <div className="flex flex-wrap gap-2">
              <UserRoleBadge role={user.role} />
              <UserStatusBadge isActive={user.isActive} />
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {user.permissions.canEditSelf ? (
            <Button variant="outline" asChild>
              <Link href="/settings/profile">Edit my profile</Link>
            </Button>
          ) : null}
          {isAdmin ? (
            <>
              <Button variant="outline" onClick={() => setEditOpen(true)}>
                Edit
              </Button>
              {user.id !== actorId ? (
                <Button
                  variant={user.isActive ? 'destructive' : 'default'}
                  onClick={() => setToggleOpen(true)}
                >
                  {user.isActive ? 'Deactivate' : 'Reactivate'}
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contact & work</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="flex items-center gap-2">
              <Mail className="size-4 text-muted-foreground" aria-hidden />
              <a href={`mailto:${user.email}`} className="hover:underline">{user.email}</a>
            </p>
            <p className="flex items-center gap-2">
              <Phone className="size-4 text-muted-foreground" aria-hidden />
              {user.phone ?? '—'}
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 pt-2">
              <dt className="text-muted-foreground">Manager</dt>
              <dd>
                {user.managerId ? (
                  <Link href={`/team/users/${user.managerId}`} className="hover:underline">
                    {user.managerName ?? 'Unnamed'}
                  </Link>
                ) : (
                  '—'
                )}
              </dd>
              <dt className="text-muted-foreground">Employee ID</dt>
              <dd>{user.employeeId ?? '—'}</dd>
              <dt className="text-muted-foreground">Timezone</dt>
              <dd>{user.timezone}</dd>
              <dt className="text-muted-foreground">Capacity</dt>
              <dd>{user.weeklyCapacityHours} h / week</dd>
              <dt className="text-muted-foreground">Working days</dt>
              <dd>{user.workingDays.map((d) => DAY_NAMES[d]).join(', ') || '—'}</dd>
              <dt className="text-muted-foreground">Joined</dt>
              <dd>{formatIsoInTZ(user.joinedAt, user.timezone, 'd MMM yyyy')}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">This week</CardTitle>
            <CardDescription>Week of {format(parseISO(user.stats.weekStartDate), 'd MMM')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="space-y-2">
              <p className="text-2xl font-semibold tabular-nums">
                {formatDuration(user.stats.thisWeekSeconds)}
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  of {user.weeklyCapacityHours}h
                </span>
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
            </div>
            <div>
              <p className="text-muted-foreground">Last submitted timesheet</p>
              <p>
                {user.stats.lastSubmission
                  ? `Week of ${format(parseISO(user.stats.lastSubmission.weekStartDate), 'd MMM yyyy')} · ${user.stats.lastSubmission.status}`
                  : 'None yet'}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Direct reports</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {user.directReports.length === 0 ? (
              <p className="text-muted-foreground">No direct reports.</p>
            ) : (
              <ul className="space-y-1.5">
                {user.directReports.map((r) => (
                  <li key={r.id} className={r.isActive ? undefined : 'opacity-60'}>
                    <Link href={`/team/users/${r.id}`} className="hover:underline">
                      {displayName(r)}
                    </Link>
                    {r.isActive ? null : <span className="text-muted-foreground"> (inactive)</span>}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent entries</CardTitle>
        </CardHeader>
        <CardContent>
          {user.stats.recentEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">No time entries yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {user.stats.recentEntries.map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-2">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: e.projectColor ?? 'hsl(var(--muted-foreground))' }}
                  />
                  <span className="w-24 shrink-0 text-muted-foreground">
                    {format(parseISO(e.entryDate), 'EEE d MMM')}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{e.projectName ?? 'Idle'}</span>
                    {e.description ? <span className="text-muted-foreground"> — {e.description}</span> : null}
                  </span>
                  <span className="tabular-nums">{formatDuration(e.durationSeconds)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {isAdmin && editOpen ? (
        <EditUserDialog userId={user.id} open onOpenChange={setEditOpen} managers={managerOptions(all)} />
      ) : null}
      {isAdmin && toggleOpen ? (
        <DeactivateUserDialog
          user={{ id: user.id, name: displayName(user), isActive: user.isActive }}
          open
          onOpenChange={setToggleOpen}
        />
      ) : null}
    </div>
  );
}
