'use client';

import { format, parseISO } from 'date-fns';
import { CalendarCog, ChevronLeft, ChevronRight, PlayCircle } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { Button } from '@/components/ui/button';
import { useAttendanceCalendar } from '@/hooks/use-attendance';
import { shiftMonth, weekdayOfDateKey } from '@/lib/attendance';
import type { Role } from '@/lib/db/schema';
import { formatHoursMinutes } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { CalendarDay } from '@/types/attendance';

import { CalendarDayDrawer } from './CalendarDayDrawer';
import { FinalizeDayDialog } from './FinalizeDayDialog';
import { HolidayManagerDialog } from './HolidayManagerDialog';
import { UserSelector } from './UserSelector';
import {
  ATTENDANCE_STATUS_LABELS,
  STATUS_CELL_STYLES,
  STATUS_DOT_STYLES,
  errorMessage,
  formatTimeInTz,
} from './attendance-format';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const LEGEND = ['present', 'late', 'half_day', 'absent', 'holiday', 'weekend'] as const;

/**
 * Monthly attendance grid (modules/attendance.md §4.1). Month and selected user
 * live in the URL (?month=YYYY-MM&userId=) so views are linkable from notifications.
 */
export function CalendarView({
  viewer,
  initialMonth,
  initialUserId,
}: {
  viewer: { id: string; role: Role };
  initialMonth: string;
  initialUserId?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [month, setMonth] = useState(initialMonth);
  const [userId, setUserId] = useState<string | undefined>(initialUserId);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const { data, isLoading, isFetching, error } = useAttendanceCalendar(month, userId);

  const canPickUser = viewer.role !== 'employee';
  const isAdmin = viewer.role === 'admin';

  function sync(nextMonth: string, nextUser: string | undefined) {
    const params = new URLSearchParams({ month: nextMonth });
    if (nextUser) params.set('userId', nextUser);
    router.replace(`${pathname}?${params}`, { scroll: false });
  }
  function goMonth(next: string) {
    setMonth(next);
    sync(next, userId);
  }
  function pickUser(next: string | undefined) {
    setUserId(next);
    sync(month, next);
  }

  const viewerTimeZone = useUserTimeZone();
  const days = data?.days ?? [];
  const leadingBlanks = days[0] ? (weekdayOfDateKey(days[0].date) + 6) % 7 : 0;
  const openDay = openDate ? (days.find((d) => d.date === openDate) ?? null) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => goMonth(shiftMonth(month, -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <h2 className="min-w-40 text-center text-lg font-semibold">
            {format(parseISO(`${month}-01`), 'MMMM yyyy')}
          </h2>
          <Button variant="outline" size="icon" aria-label="Next month" onClick={() => goMonth(shiftMonth(month, 1))}>
            <ChevronRight className="size-4" />
          </Button>
          {data && month !== data.today.slice(0, 7) ? (
            <Button variant="ghost" size="sm" onClick={() => goMonth(data.today.slice(0, 7))}>
              Today
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canPickUser ? <UserSelector selfId={viewer.id} value={userId} onChange={pickUser} /> : null}
          {isAdmin ? (
            <>
              <Button variant="outline" onClick={() => setHolidaysOpen(true)}>
                <CalendarCog className="size-4" /> Holidays
              </Button>
              <Button variant="outline" onClick={() => setFinalizeOpen(true)}>
                <PlayCircle className="size-4" /> Finalize day
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {data ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {LEGEND.map((s) => (
            <span key={s} className="flex items-center gap-1.5">
              <span className={cn('size-2.5 rounded-full', STATUS_DOT_STYLES[s])} />
              {ATTENDANCE_STATUS_LABELS[s]}
              <span className="tabular-nums text-foreground">{data.summary[s]}</span>
            </span>
          ))}
          {canPickUser ? <span className="ml-auto">Showing {data.user.name}</span> : null}
        </div>
      ) : null}

      {error ? (
        <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">
          {errorMessage(error, 'Could not load attendance')}
        </p>
      ) : (
        <div className={cn('rounded-lg border p-2 transition-opacity', isFetching && !isLoading && 'opacity-70')}>
          <div className="grid grid-cols-7 gap-1.5 pb-1.5">
            {WEEKDAYS.map((d) => (
              <div key={d} className="px-1 text-center text-xs font-medium text-muted-foreground">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {isLoading
              ? Array.from({ length: 35 }, (_, i) => (
                  <div key={i} className="h-24 animate-pulse rounded-md bg-muted/40" />
                ))
              : (
                  <>
                    {Array.from({ length: leadingBlanks }, (_, i) => (
                      <div key={`blank-${i}`} aria-hidden />
                    ))}
                    {days.map((day) => (
                      <CalendarDayCell
                        key={day.date}
                        day={day}
                        tz={data?.user.timezone ?? viewerTimeZone}
                        isToday={day.date === data?.today}
                        onOpen={() => setOpenDate(day.date)}
                      />
                    ))}
                  </>
                )}
          </div>
        </div>
      )}

      <CalendarDayDrawer
        day={openDay}
        user={data?.user ?? null}
        canCorrect={data?.canCorrect ?? false}
        onOpenChange={(o) => !o && setOpenDate(null)}
      />
      {isAdmin ? (
        <>
          <HolidayManagerDialog open={holidaysOpen} onOpenChange={setHolidaysOpen} initialYear={Number(month.slice(0, 4))} />
          <FinalizeDayDialog open={finalizeOpen} onOpenChange={setFinalizeOpen} />
        </>
      ) : null}
    </div>
  );
}

function CalendarDayCell({
  day,
  tz,
  isToday,
  onOpen,
}: {
  day: CalendarDay;
  tz: string;
  isToday: boolean;
  onOpen: () => void;
}) {
  const r = day.record;
  const label = day.status ? ATTENDANCE_STATUS_LABELS[day.status] : 'No status';
  const title = [
    format(parseISO(day.date), 'EEE, MMM d'),
    label,
    day.holiday?.name,
    r?.clockInAt ? `${formatTimeInTz(r.clockInAt, tz)}–${r.clockOutAt ? formatTimeInTz(r.clockOutAt, tz) : '…'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      type="button"
      onClick={onOpen}
      title={title}
      aria-label={title}
      className={cn(
        'flex h-24 flex-col rounded-md border p-1.5 text-left text-xs transition hover:ring-2 hover:ring-ring/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        day.status ? STATUS_CELL_STYLES[day.status] : 'bg-background text-muted-foreground',
        isToday && 'ring-2 ring-primary',
      )}
    >
      <div className="flex items-center justify-between">
        <span className={cn('font-semibold tabular-nums', isToday && 'text-primary')}>
          {Number(day.date.slice(8))}
        </span>
        {r?.correctedBy ? <span className="text-[10px] opacity-70">edited</span> : null}
      </div>
      <div className="mt-auto space-y-0.5">
        {day.holiday ? <p className="truncate font-medium">{day.holiday.name}</p> : null}
        {r?.clockInAt ? (
          <>
            {/* inline-block: narrow cells wrap between the two times, never before AM/PM */}
            <p className="font-mono text-[10px] tabular-nums sm:text-xs">
              <span className="inline-block whitespace-nowrap">{formatTimeInTz(r.clockInAt, tz)}–</span>
              <span className="inline-block whitespace-nowrap">
                {r.clockOutAt ? formatTimeInTz(r.clockOutAt, tz) : '…'}
              </span>
            </p>
            {r.clockOutAt ? (
              <p className="font-medium tabular-nums">{formatHoursMinutes(r.totalWorkedSeconds)} h</p>
            ) : null}
          </>
        ) : day.status && day.status !== 'weekend' && !day.holiday ? (
          <p className="hidden truncate sm:block">{label}</p>
        ) : null}
      </div>
    </button>
  );
}
