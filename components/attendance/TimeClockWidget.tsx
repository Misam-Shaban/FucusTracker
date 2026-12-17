'use client';

import { formatInTimeZone } from 'date-fns-tz';
import { Coffee, LogIn, LogOut, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAttendanceAction, useAttendanceToday } from '@/hooks/use-attendance';
import { clockIn, clockOut } from '@/lib/actions/attendance.actions';
import { computeWorkedSeconds } from '@/lib/attendance';
import { formatClock, formatDuration, formatTimeOfDay, TIME_WITH_SECONDS_FORMAT } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { TodayAttendance } from '@/types/attendance';

import { AttendanceStatusBadge } from './AttendanceBadges';
import { ATTENDANCE_STATUS_LABELS, errorMessage, formatTimeInTz } from './attendance-format';

function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Net worked so far: final total once clocked out, otherwise live (lunch-aware). */
function workedSoFar(t: TodayAttendance, now: Date): number {
  const r = t.record;
  if (!r?.clockInAt) return 0;
  if (r.clockOutAt) return r.totalWorkedSeconds;
  return computeWorkedSeconds(new Date(r.clockInAt), now, r.recordDate, t.timezone, t.office);
}

/**
 * Big live clock (user timezone) + Clock In / Clock Out + today's summary and
 * activity (modules/attendance.md §4.2). `focus` = large standalone layout.
 */
export function TimeClockWidget({ focus = false }: { focus?: boolean }) {
  const { data: today, isLoading, error } = useAttendanceToday();
  const now = useNow();
  const doClockIn = useAttendanceAction(clockIn);
  const doClockOut = useAttendanceAction(clockOut);

  if (isLoading) {
    return <div className="h-72 animate-pulse rounded-xl border bg-muted/40" aria-hidden />;
  }
  if (error || !today) {
    return (
      <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">
        {errorMessage(error, 'Could not load today’s attendance')}
      </p>
    );
  }

  const r = today.record;
  const clockedIn = Boolean(r?.clockInAt);
  const clockedOut = Boolean(r?.clockOutAt);
  const pending = doClockIn.isPending || doClockOut.isPending;
  const worked = workedSoFar(today, now);
  const remaining = Math.max(0, today.expectedSeconds - worked);
  const status = r?.clockInAt ? r.status : today.holiday ? 'holiday' : today.isWorkingDay ? 'pending' : 'weekend';

  async function onClockIn() {
    try {
      const res = await doClockIn.mutateAsync(undefined);
      toast.success(
        res.status === 'late'
          ? `Clocked in — ${res.lateMinutes} min late`
          : 'Clocked in. Have a good day!',
      );
    } catch (e) {
      toast.error(errorMessage(e, 'Could not clock in'));
    }
  }

  async function onClockOut() {
    try {
      const res = await doClockOut.mutateAsync(undefined);
      toast.success(`Clocked out — ${formatDuration(res.totalWorkedSeconds)} worked`);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not clock out'));
    }
  }

  return (
    <div className={cn('grid gap-6', focus ? 'mx-auto max-w-3xl' : 'lg:grid-cols-[2fr_1fr]')}>
      <Card>
        <CardContent className="flex flex-col items-center gap-5 py-10 text-center">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">
              {formatInTimeZone(now, today.timezone, 'EEEE, MMMM d, yyyy')}
            </p>
            <p
              className={cn(
                'whitespace-nowrap font-mono font-semibold tabular-nums tracking-tight',
                focus ? 'text-4xl sm:text-7xl' : 'text-4xl sm:text-5xl',
              )}
              aria-live="off"
            >
              {formatInTimeZone(now, today.timezone, TIME_WITH_SECONDS_FORMAT)}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
            <AttendanceStatusBadge status={status} />
            {today.holiday ? (
              <span className="text-muted-foreground">Holiday: {today.holiday.name}</span>
            ) : null}
            {!today.isWorkingDay && !today.holiday ? (
              <span className="text-muted-foreground">Non-working day — clocking in is optional</span>
            ) : null}
            {r?.status === 'late' ? (
              <span className="text-muted-foreground">{r.lateMinutes} min after office start</span>
            ) : null}
          </div>

          {!clockedIn ? (
            <Button size="lg" className="h-12 min-w-48 text-base" disabled={pending} onClick={onClockIn}>
              {doClockIn.isPending ? <Loader2 className="size-5 animate-spin" /> : <LogIn className="size-5" />}
              Clock In
            </Button>
          ) : !clockedOut ? (
            <div className="space-y-2">
              <p className="font-mono text-2xl tabular-nums">{formatClock(worked)}</p>
              <Button
                size="lg"
                variant="destructive"
                className="h-12 min-w-48 text-base"
                disabled={pending}
                onClick={onClockOut}
              >
                {doClockOut.isPending ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <LogOut className="size-5" />
                )}
                Clock Out
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              You clocked out at {formatTimeInTz(r?.clockOutAt ?? null, today.timezone)}. See you
              tomorrow!
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            Office hours {formatTimeOfDay(today.office.officeStartTime)}–
            {formatTimeOfDay(today.office.officeEndTime)} · grace {today.office.gracePeriodMinutes} min ·
            lunch {formatTimeOfDay(today.office.lunchStartTime)}–{formatTimeOfDay(today.office.lunchEndTime)}
          </p>
        </CardContent>
      </Card>

      <div className={cn('grid gap-6', focus && 'sm:grid-cols-2')}>
        <TodaySummaryCard
          today={today}
          worked={worked}
          remaining={clockedOut ? 0 : remaining}
        />
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Recent activity</CardTitle>
          </CardHeader>
          <CardContent>
            {today.activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing yet today.</p>
            ) : (
              <ol className="space-y-2 text-sm">
                {today.activity.map((a, i) => (
                  <li key={`${a.type}-${a.at}-${i}`} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      {a.type === 'clock_in' ? (
                        <LogIn className="size-4 text-emerald-600 dark:text-emerald-400" />
                      ) : a.type === 'clock_out' ? (
                        <LogOut className="size-4 text-red-600 dark:text-red-400" />
                      ) : (
                        <Coffee className="size-4 text-muted-foreground" />
                      )}
                      {a.label}
                    </span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {formatTimeInTz(a.at, today.timezone)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Worked so far / break time / expected remaining. */
export function TodaySummaryCard({
  today,
  worked,
  remaining,
}: {
  today: TodayAttendance;
  worked: number;
  remaining: number;
}) {
  const r = today.record;
  const rows: [string, string][] = [
    ['Clock in', formatTimeInTz(r?.clockInAt ?? null, today.timezone)],
    ['Clock out', formatTimeInTz(r?.clockOutAt ?? null, today.timezone)],
    ['Worked', formatDuration(worked)],
    ['Break / away', formatDuration(today.awaySeconds)],
    ['Expected remaining', today.isWorkingDay && !today.holiday ? formatDuration(remaining) : '—'],
  ];
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Today</CardTitle>
        <CardDescription>
          {r ? ATTENDANCE_STATUS_LABELS[r.status] : 'Not clocked in'} · expected{' '}
          {formatDuration(today.expectedSeconds)} (lunch excluded)
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="space-y-2 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
