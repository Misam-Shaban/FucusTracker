import 'server-only';

import { and, eq, isNotNull, isNull } from 'drizzle-orm';

import {
  computeClockOutStatus,
  computeEarlyMinutes,
  computeWorkedSeconds,
  expectedWorkSeconds,
  findHoliday,
  isWorkingDay,
  wallClockToUTC,
} from '@/lib/attendance';
import { db } from '@/lib/db';
import { attendanceRecords, users } from '@/lib/db/schema';
import { BadRequestError } from '@/lib/errors';
import {
  getOrgAttendanceSettings,
  listHolidaysInRange,
} from '@/lib/queries/attendance.queries';
import { addDaysToDateKey, toDateKey, todayDateKey } from '@/lib/week';

/**
 * End-of-day finalization (modules/attendance.md §8 "Auto-Absence").
 * v1: triggered manually by an admin (POST /api/attendance/finalize-day).
 * Cron-ready: pure function of (org, date, now) and idempotent — re-running a
 * day changes nothing that was already finalized.
 *
 * For each active user in the org:
 *  - open record (clocked in, never out) → auto clock-out at office end, notes 'auto'
 *  - working day, not a holiday, joined on/before the date, no record → `absent` row
 * A user whose local day has not reached office end yet is skipped (so a 23:59
 * run, or a mid-day manual run, never marks someone absent early).
 */

export type FinalizeDayResult = {
  date: string;
  markedAbsent: number;
  autoClockedOut: number;
  skipped: number;
};

export async function finalizeAttendanceDay(
  organizationId: string,
  requestedDate?: string,
  now: Date = new Date(),
): Promise<FinalizeDayResult> {
  const settings = await getOrgAttendanceSettings(organizationId);
  const orgToday = todayDateKey(settings.timezone, now);
  const date = requestedDate ?? addDaysToDateKey(orgToday, -1);
  if (date > orgToday) throw new BadRequestError('Cannot finalize a future date');

  const [members, holidayList] = await Promise.all([
    db
      .select()
      .from(users)
      .where(and(eq(users.organizationId, organizationId), eq(users.isActive, true))),
    listHolidaysInRange(organizationId, date, date),
  ]);
  const holiday = findHoliday(date, holidayList);
  const expected = expectedWorkSeconds(settings);

  const result: FinalizeDayResult = { date, markedAbsent: 0, autoClockedOut: 0, skipped: 0 };

  for (const user of members) {
    const officeEnd = wallClockToUTC(date, settings.officeEndTime, user.timezone);
    if (now < officeEnd) {
      result.skipped += 1;
      continue;
    }
    const working = isWorkingDay(date, user.workingDays);

    const changed = await db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.organizationId, organizationId),
            eq(attendanceRecords.userId, user.id),
            eq(attendanceRecords.recordDate, date),
          ),
        )
        .for('update')
        .limit(1);

      if (record?.clockInAt && !record.clockOutAt) {
        const clockOutAt = officeEnd > record.clockInAt ? officeEnd : record.clockInAt;
        const worked = computeWorkedSeconds(record.clockInAt, clockOutAt, date, user.timezone, settings);
        const flags = { isWorkingDay: working, isHoliday: Boolean(holiday) };
        await tx
          .update(attendanceRecords)
          .set({
            clockOutAt,
            totalWorkedSeconds: worked,
            earlyMinutes: computeEarlyMinutes(clockOutAt, date, user.timezone, settings, working),
            status: computeClockOutStatus(record.status, worked, expected, flags),
            notes: record.notes ? `${record.notes} · auto` : 'auto',
          })
          .where(
            and(
              eq(attendanceRecords.id, record.id),
              isNotNull(attendanceRecords.clockInAt),
              isNull(attendanceRecords.clockOutAt),
            ),
          );
        return 'clocked_out' as const;
      }

      if (record || !working || holiday) return null;
      if (toDateKey(user.joinedAt, user.timezone) > date) return null;

      const inserted = await tx
        .insert(attendanceRecords)
        .values({
          organizationId,
          userId: user.id,
          recordDate: date,
          status: 'absent',
          notes: 'auto',
        })
        .onConflictDoNothing({ target: [attendanceRecords.userId, attendanceRecords.recordDate] })
        .returning({ id: attendanceRecords.id });
      return inserted.length > 0 ? ('absent' as const) : null;
    });

    if (changed === 'clocked_out') result.autoClockedOut += 1;
    else if (changed === 'absent') result.markedAbsent += 1;
  }

  return result;
}
