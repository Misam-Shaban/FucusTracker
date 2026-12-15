'use client';

import { useEffect, useState } from 'react';

import { formatTimeInTz } from '@/components/attendance/attendance-format';
import { computeWorkedSeconds } from '@/lib/attendance';
import { formatDuration, formatTimeOfDay } from '@/lib/time';
import type { TodayAttendance } from '@/types/attendance';

import { ClockButton } from './ClockButton';

function useMinuteTick(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Employee: clock-in time, worked so far (live, lunch-aware), expected remaining + Clock In/Out. */
export function AttendanceTodayCard({ attendance: t }: { attendance: TodayAttendance }) {
  const now = useMinuteTick();
  const r = t.record;
  const clockedIn = Boolean(r?.clockInAt);
  const clockedOut = Boolean(r?.clockOutAt);
  const worked = !r?.clockInAt
    ? 0
    : r.clockOutAt
      ? r.totalWorkedSeconds
      : computeWorkedSeconds(new Date(r.clockInAt), now, r.recordDate, t.timezone, t.office);
  const remaining = Math.max(0, t.expectedSeconds - worked);

  const offNote = t.holiday
    ? `Holiday — ${t.holiday.name}`
    : !t.isWorkingDay
      ? 'Not a working day'
      : null;

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Clock in</dt>
          <dd className="tabular-nums">{formatTimeInTz(r?.clockInAt ?? null, t.timezone)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Worked</dt>
          <dd className="tabular-nums">{formatDuration(worked)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{clockedOut ? 'Clock out' : 'Remaining'}</dt>
          <dd className="tabular-nums">
            {clockedOut
              ? formatTimeInTz(r?.clockOutAt ?? null, t.timezone)
              : formatDuration(remaining)}
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {offNote ?? `Office ${formatTimeOfDay(t.office.officeStartTime)}–${formatTimeOfDay(t.office.officeEndTime)}`}
        </p>
        <ClockButton clockedIn={clockedIn} clockedOut={clockedOut} />
      </div>
    </div>
  );
}
