'use server';

import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { runAction } from '@/lib/actions/result';
import {
  computeClockInStatus,
  computeClockOutStatus,
  computeEarlyMinutes,
  computeWorkedSeconds,
  expectedWorkSeconds,
  isWorkingDay,
} from '@/lib/attendance';
import { finalizeAttendanceDay, type FinalizeDayResult } from '@/lib/attendance-finalize';
import { db, type DbExecutor } from '@/lib/db';
import {
  attendanceRecords,
  auditLogs,
  awayEntries,
  holidays,
  type AttendanceRecord,
  type AttendanceStatus,
} from '@/lib/db/schema';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/lib/errors';
import { createNotification } from '@/lib/notifications';
import {
  canCorrectAttendance,
  canViewUser,
  getCurrentUser,
  requireRole,
} from '@/lib/permissions';
import {
  getAttendanceRecord,
  getOrgAttendanceSettings,
  isHolidayOn,
} from '@/lib/queries/attendance.queries';
import { getUserInOrg } from '@/lib/queries/users.queries';
import { secondsBetween } from '@/lib/time';
import {
  attendanceCorrectionSchema,
  awayEntryIdSchema,
  awayEntrySchema,
  finalizeDaySchema,
  holidayIdSchema,
  holidaySchema,
  type AttendanceCorrectionInput,
  type AwayEntryInput,
  type FinalizeDayInput,
  type HolidayInput,
} from '@/lib/validations/attendance';
import { addDaysToDateKey, toDateKey, todayDateKey } from '@/lib/week';
import type { ActionResult } from '@/types';
import type { HolidayItem } from '@/types/attendance';

/** Attendance mutations (modules/attendance.md §6, §8). */

export type ClockResult = {
  id: string;
  date: string;
  status: AttendanceStatus;
  clockInAt: string | null;
  clockOutAt: string | null;
  lateMinutes: number;
  totalWorkedSeconds: number;
};

function toClockResult(r: AttendanceRecord): ClockResult {
  return {
    id: r.id,
    date: r.recordDate,
    status: r.status,
    clockInAt: r.clockInAt?.toISOString() ?? null,
    clockOutAt: r.clockOutAt?.toISOString() ?? null,
    lateMinutes: r.lateMinutes,
    totalWorkedSeconds: r.totalWorkedSeconds,
  };
}

function revalidateAttendance() {
  revalidatePath('/attendance', 'layout');
}

/** One clock-in/out at a time per user (double-click / two tabs). */
async function lockUserAttendance(tx: DbExecutor, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`attendance:${userId}`}))`);
}

// ─── Clock in / out ─────────────────────────────────────────────────────────

/**
 * Clock in for the user-local today. Weekends and holidays are allowed and
 * always `present` (§8 rules 2–3); otherwise `late` after office start + grace.
 */
export async function clockIn(): Promise<ActionResult<ClockResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const now = new Date();
    const date = todayDateKey(actor.timezone, now);
    const [settings, holiday] = await Promise.all([
      getOrgAttendanceSettings(actor.organizationId),
      isHolidayOn(actor.organizationId, date),
    ]);
    const { status, lateMinutes } = computeClockInStatus(now, date, actor.timezone, settings, {
      isWorkingDay: isWorkingDay(date, actor.workingDays),
      isHoliday: Boolean(holiday),
    });

    const record = await db.transaction(async (tx) => {
      await lockUserAttendance(tx, actor.id);
      const existing = await getAttendanceRecord(actor.organizationId, actor.id, date, tx);
      if (existing?.clockInAt) {
        throw new ConflictError(
          existing.clockOutAt ? 'You already clocked out today' : 'Already clocked in',
        );
      }
      const values = { clockInAt: now, status, lateMinutes, clockOutAt: null, totalWorkedSeconds: 0 };
      if (existing) {
        // e.g. an `absent` row from a manual finalize — the user showed up after all.
        const [row] = await tx
          .update(attendanceRecords)
          .set(values)
          .where(and(eq(attendanceRecords.id, existing.id), isNull(attendanceRecords.clockInAt)))
          .returning();
        if (!row) throw new ConflictError('Already clocked in');
        return row;
      }
      const [row] = await tx
        .insert(attendanceRecords)
        .values({ organizationId: actor.organizationId, userId: actor.id, recordDate: date, ...values })
        .onConflictDoNothing({ target: [attendanceRecords.userId, attendanceRecords.recordDate] })
        .returning();
      if (!row) throw new ConflictError('Already clocked in');
      return row;
    });

    revalidateAttendance();
    return toClockResult(record);
  });
}

/**
 * Clock out of today's record (or yesterday's, if the shift crossed midnight).
 * Net worked = gross − lunch (when the shift covers the whole lunch window);
 * under half the expected hours on a working day → `half_day`.
 */
export async function clockOut(): Promise<ActionResult<ClockResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const now = new Date();
    const today = todayDateKey(actor.timezone, now);
    const settings = await getOrgAttendanceSettings(actor.organizationId);

    const record = await db.transaction(async (tx) => {
      await lockUserAttendance(tx, actor.id);
      let open = await getAttendanceRecord(actor.organizationId, actor.id, today, tx);
      if (!open?.clockInAt) {
        const prev = await getAttendanceRecord(
          actor.organizationId,
          actor.id,
          addDaysToDateKey(today, -1),
          tx,
        );
        if (prev?.clockInAt && !prev.clockOutAt) open = prev;
      }
      if (!open?.clockInAt) throw new BadRequestError('Clock in first');
      if (open.clockOutAt) throw new ConflictError('Already clocked out');
      if (now < open.clockInAt) throw new BadRequestError('Clock-out cannot be before clock-in');

      const date = open.recordDate;
      const working = isWorkingDay(date, actor.workingDays);
      const holiday = await isHolidayOn(actor.organizationId, date, tx);
      const worked = computeWorkedSeconds(open.clockInAt, now, date, actor.timezone, settings);
      const status = computeClockOutStatus(open.status, worked, expectedWorkSeconds(settings), {
        isWorkingDay: working,
        isHoliday: Boolean(holiday),
      });

      const [row] = await tx
        .update(attendanceRecords)
        .set({
          clockOutAt: now,
          totalWorkedSeconds: worked,
          earlyMinutes: computeEarlyMinutes(now, date, actor.timezone, settings, working),
          status,
        })
        .where(and(eq(attendanceRecords.id, open.id), isNull(attendanceRecords.clockOutAt)))
        .returning();
      if (!row) throw new ConflictError('Already clocked out');
      return row;
    });

    revalidateAttendance();
    return toClockResult(record);
  });
}

// ─── Corrections (Manager → team, Admin → anyone) ───────────────────────────

export async function correctAttendance(
  input: AttendanceCorrectionInput,
): Promise<ActionResult<ClockResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const data = attendanceCorrectionSchema.parse(input);
    if (!(await canCorrectAttendance(actor, data.userId))) {
      throw new ForbiddenError(
        data.userId === actor.id
          ? 'Your own attendance must be corrected by an admin'
          : "You can only correct your team's attendance",
      );
    }
    const target = await getUserInOrg(actor.organizationId, data.userId);
    if (!target) throw new NotFoundError('User not found');

    const tz = target.timezone;
    const now = new Date();
    if (data.date > todayDateKey(tz, now)) throw new BadRequestError('Cannot correct a future date');
    const clockInAt = data.clockInAt ? new Date(data.clockInAt) : null;
    const clockOutAt = data.clockOutAt ? new Date(data.clockOutAt) : null;
    if (clockInAt && toDateKey(clockInAt, tz) !== data.date) {
      throw new BadRequestError(`Clock-in must be on ${data.date} (${tz})`);
    }
    if ((clockInAt && clockInAt > now) || (clockOutAt && clockOutAt > now)) {
      throw new BadRequestError('Times cannot be in the future');
    }
    if (clockInAt && clockOutAt && secondsBetween(clockInAt, clockOutAt) > 24 * 3600) {
      throw new BadRequestError('A shift cannot exceed 24 hours');
    }

    const [settings, holiday] = await Promise.all([
      getOrgAttendanceSettings(actor.organizationId),
      isHolidayOn(actor.organizationId, data.date),
    ]);
    const working = isWorkingDay(data.date, target.workingDays);
    const lateMinutes =
      clockInAt && data.status === 'late'
        ? computeClockInStatus(clockInAt, data.date, tz, settings, {
            isWorkingDay: working,
            isHoliday: Boolean(holiday),
          }).lateMinutes
        : 0;
    const values = {
      clockInAt,
      clockOutAt,
      status: data.status,
      lateMinutes,
      earlyMinutes: clockOutAt ? computeEarlyMinutes(clockOutAt, data.date, tz, settings, working) : 0,
      totalWorkedSeconds:
        clockInAt && clockOutAt ? computeWorkedSeconds(clockInAt, clockOutAt, data.date, tz, settings) : 0,
      notes: data.notes || null,
      correctedBy: actor.id,
    };

    const record = await db.transaction(async (tx) => {
      await lockUserAttendance(tx, target.id);
      const before = await getAttendanceRecord(actor.organizationId, target.id, data.date, tx);
      const [row] = before
        ? await tx
            .update(attendanceRecords)
            .set(values)
            .where(eq(attendanceRecords.id, before.id))
            .returning()
        : await tx
            .insert(attendanceRecords)
            .values({
              organizationId: actor.organizationId,
              userId: target.id,
              recordDate: data.date,
              ...values,
            })
            .returning();
      if (!row) throw new Error('Failed to save attendance correction');

      const snapshot = (r: AttendanceRecord | undefined) =>
        r
          ? {
              status: r.status,
              clockInAt: r.clockInAt?.toISOString() ?? null,
              clockOutAt: r.clockOutAt?.toISOString() ?? null,
              totalWorkedSeconds: r.totalWorkedSeconds,
            }
          : null;
      await tx.insert(auditLogs).values({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'attendance.correct',
        targetType: 'attendance_record',
        targetId: row.id,
        metadata: {
          userId: target.id,
          date: data.date,
          before: snapshot(before),
          after: snapshot(row),
          ...(data.notes ? { notes: data.notes } : {}),
        },
      });
      if (target.id !== actor.id) {
        await createNotification(
          {
            organizationId: actor.organizationId,
            recipientId: target.id,
            actorId: actor.id,
            type: 'attendance_corrected',
            title: 'Your attendance was corrected',
            body: `${data.date} · ${data.status.replace('_', ' ')}`,
            link: `/attendance?month=${data.date.slice(0, 7)}`,
            metadata: { recordId: row.id, date: data.date },
          },
          tx,
        );
      }
      return row;
    });

    revalidateAttendance();
    return toClockResult(record);
  });
}

// ─── Away entries ───────────────────────────────────────────────────────────

export type AwayEntryResult = { id: string; userId: string; entryDate: string; durationSeconds: number };

/** Manual away time. Others' entries: Manager (team) / Admin. No overlap per user per day. */
export async function addAwayEntry(input: AwayEntryInput): Promise<ActionResult<AwayEntryResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const data = awayEntrySchema.parse(input);
    const targetId = data.userId ?? actor.id;
    if (targetId !== actor.id && !(await canViewUser(actor, targetId))) {
      throw new ForbiddenError("You can only add away time for your team");
    }
    const target = targetId === actor.id ? actor : await getUserInOrg(actor.organizationId, targetId);
    if (!target) throw new NotFoundError('User not found');

    const startTime = new Date(data.startTime);
    const endTime = new Date(data.endTime);
    if (toDateKey(startTime, target.timezone) !== data.entryDate) {
      throw new BadRequestError(`Start time must be on ${data.entryDate} (${target.timezone})`);
    }
    if (startTime > new Date()) throw new BadRequestError('Away time cannot start in the future');

    const row = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`away:${target.id}`}))`);
      const [overlap] = await tx
        .select({ id: awayEntries.id, startTime: awayEntries.startTime, endTime: awayEntries.endTime })
        .from(awayEntries)
        .where(
          and(
            eq(awayEntries.organizationId, actor.organizationId),
            eq(awayEntries.userId, target.id),
            eq(awayEntries.entryDate, data.entryDate),
            lt(awayEntries.startTime, endTime),
            gt(awayEntries.endTime, startTime),
          ),
        )
        .limit(1);
      if (overlap) {
        throw new ConflictError('Overlaps another away entry', {
          id: overlap.id,
          startTime: overlap.startTime.toISOString(),
          endTime: overlap.endTime.toISOString(),
        });
      }
      const [inserted] = await tx
        .insert(awayEntries)
        .values({
          organizationId: actor.organizationId,
          userId: target.id,
          entryDate: data.entryDate,
          startTime,
          endTime,
          durationSeconds: secondsBetween(startTime, endTime),
          reason: data.reason,
          notes: data.notes || null,
        })
        .returning();
      if (!inserted) throw new Error('Failed to add away entry');
      return inserted;
    });

    revalidateAttendance();
    return {
      id: row.id,
      userId: row.userId,
      entryDate: row.entryDate,
      durationSeconds: row.durationSeconds,
    };
  });
}

/** Delete a manual away entry: owner, their manager, or an admin. */
export async function deleteAwayEntry(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const entryId = awayEntryIdSchema.parse(id);
    const [entry] = await db
      .select({ id: awayEntries.id, userId: awayEntries.userId })
      .from(awayEntries)
      .where(and(eq(awayEntries.organizationId, actor.organizationId), eq(awayEntries.id, entryId)))
      .limit(1);
    if (!entry) throw new NotFoundError('Away entry not found');
    if (entry.userId !== actor.id && !(await canViewUser(actor, entry.userId))) {
      throw new ForbiddenError("You cannot delete this user's away time");
    }
    await db
      .delete(awayEntries)
      .where(and(eq(awayEntries.organizationId, actor.organizationId), eq(awayEntries.id, entryId)));
    revalidateAttendance();
    return { id: entryId };
  });
}

// ─── Holidays (Admin) ───────────────────────────────────────────────────────

export async function createHoliday(input: HolidayInput): Promise<ActionResult<HolidayItem>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    const data = holidaySchema.parse(input);
    const [row] = await db
      .insert(holidays)
      .values({ organizationId: actor.organizationId, ...data })
      .onConflictDoNothing({ target: [holidays.organizationId, holidays.date] })
      .returning();
    if (!row) throw new ConflictError('A holiday already exists on that date');
    revalidateAttendance();
    return { id: row.id, name: row.name, date: row.date, isRecurringYearly: row.isRecurringYearly };
  });
}

export async function deleteHoliday(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    const holidayId = holidayIdSchema.parse(id);
    const deleted = await db
      .delete(holidays)
      .where(and(eq(holidays.organizationId, actor.organizationId), eq(holidays.id, holidayId)))
      .returning({ id: holidays.id });
    if (deleted.length === 0) throw new NotFoundError('Holiday not found');
    revalidateAttendance();
    return { id: holidayId };
  });
}

// ─── End-of-day finalize (Admin, v1 manual trigger) ─────────────────────────

export async function finalizeDay(
  input: FinalizeDayInput = {},
): Promise<ActionResult<FinalizeDayResult>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    const { date } = finalizeDaySchema.parse(input);
    const result = await finalizeAttendanceDay(actor.organizationId, date);
    revalidateAttendance();
    return result;
  });
}
