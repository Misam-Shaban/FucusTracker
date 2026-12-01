import 'server-only';

import { and, asc, eq, gte, lte, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import {
  buildCalendarDays,
  expectedWorkSeconds,
  findHoliday,
  isWorkingDay,
  monthRange,
  shortTime,
  type OfficeHours,
} from '@/lib/attendance';
import { db, type DbExecutor } from '@/lib/db';
import {
  attendanceRecords,
  awayEntries,
  holidays,
  organizations,
  timeEntries,
  users,
  type AttendanceRecord,
  type User,
} from '@/lib/db/schema';
import { ForbiddenError, NotFoundError } from '@/lib/errors';
import { canCorrectAttendance, canViewUser, type Actor } from '@/lib/permissions';
import { getUserInOrg } from '@/lib/queries/users.queries';
import { toDateKey, todayDateKey } from '@/lib/week';
import type {
  ActivityEvent,
  AttendanceCalendar,
  AttendanceRecordItem,
  AwayItem,
  AwayList,
  HolidayItem,
  TodayAttendance,
} from '@/types/attendance';

/** Attendance reads (modules/attendance.md §6, §8). Every query is org-scoped. */

export type OrgAttendanceSettings = OfficeHours & { timezone: string };

export async function getOrgAttendanceSettings(
  organizationId: string,
  ex: DbExecutor = db,
): Promise<OrgAttendanceSettings> {
  const [org] = await ex
    .select({
      timezone: organizations.timezone,
      officeStartTime: organizations.officeStartTime,
      officeEndTime: organizations.officeEndTime,
      gracePeriodMinutes: organizations.gracePeriodMinutes,
      lunchStartTime: organizations.lunchStartTime,
      lunchEndTime: organizations.lunchEndTime,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!org) throw new NotFoundError('Organization not found');
  return org;
}

/**
 * The user whose attendance the actor wants to see: self when `userId` is
 * omitted; otherwise Admin → anyone in org, Manager → direct reports.
 */
export async function resolveViewableUser(actor: User, userId?: string): Promise<User> {
  if (!userId || userId === actor.id) return actor;
  if (!(await canViewUser(actor, userId))) {
    throw new ForbiddenError("You cannot view this user's attendance");
  }
  const target = await getUserInOrg(actor.organizationId, userId);
  if (!target) throw new NotFoundError('User not found');
  return target;
}

export async function getAttendanceRecord(
  organizationId: string,
  userId: string,
  date: string,
  ex: DbExecutor = db,
): Promise<AttendanceRecord | undefined> {
  const [row] = await ex
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.organizationId, organizationId),
        eq(attendanceRecords.userId, userId),
        eq(attendanceRecords.recordDate, date),
      ),
    )
    .limit(1);
  return row;
}

/** Holidays that can fall within [from, to]: exact dates in range + every recurring one. */
export async function listHolidaysInRange(
  organizationId: string,
  from: string,
  to: string,
  ex: DbExecutor = db,
): Promise<HolidayItem[]> {
  return ex
    .select({
      id: holidays.id,
      name: holidays.name,
      date: holidays.date,
      isRecurringYearly: holidays.isRecurringYearly,
    })
    .from(holidays)
    .where(
      and(
        eq(holidays.organizationId, organizationId),
        or(
          and(gte(holidays.date, from), lte(holidays.date, to)),
          and(eq(holidays.isRecurringYearly, true), lte(holidays.date, to)),
        ),
      ),
    )
    .orderBy(asc(holidays.date));
}

/** Holidays for the Holiday manager: dated in `year`, plus recurring ones from earlier years. */
export async function listHolidaysForYear(
  organizationId: string,
  year: number,
): Promise<HolidayItem[]> {
  return listHolidaysInRange(organizationId, `${year}-01-01`, `${year}-12-31`);
}

export async function isHolidayOn(
  organizationId: string,
  date: string,
  ex: DbExecutor = db,
): Promise<HolidayItem | undefined> {
  return findHoliday(date, await listHolidaysInRange(organizationId, date, date, ex));
}

const corrector = alias(users, 'corrector');

const recordColumns = {
  record: attendanceRecords,
  correctedByName: corrector.fullName,
  correctedByEmail: corrector.email,
};

function toRecordItem(row: {
  record: AttendanceRecord;
  correctedByName: string | null;
  correctedByEmail: string | null;
}): AttendanceRecordItem {
  const r = row.record;
  return {
    id: r.id,
    userId: r.userId,
    recordDate: r.recordDate,
    clockInAt: r.clockInAt?.toISOString() ?? null,
    clockOutAt: r.clockOutAt?.toISOString() ?? null,
    status: r.status,
    lateMinutes: r.lateMinutes,
    earlyMinutes: r.earlyMinutes,
    totalWorkedSeconds: r.totalWorkedSeconds,
    notes: r.notes,
    correctedBy: r.correctedBy,
    correctedByName: row.correctedByName ?? row.correctedByEmail,
  };
}

async function listRecordItems(
  organizationId: string,
  userId: string,
  from: string,
  to: string,
): Promise<AttendanceRecordItem[]> {
  const rows = await db
    .select(recordColumns)
    .from(attendanceRecords)
    .leftJoin(
      corrector,
      and(
        eq(corrector.id, attendanceRecords.correctedBy),
        eq(corrector.organizationId, attendanceRecords.organizationId),
      ),
    )
    .where(
      and(
        eq(attendanceRecords.organizationId, organizationId),
        eq(attendanceRecords.userId, userId),
        gte(attendanceRecords.recordDate, from),
        lte(attendanceRecords.recordDate, to),
      ),
    )
    .orderBy(asc(attendanceRecords.recordDate));
  return rows.map(toRecordItem);
}

function officeInfo(s: OfficeHours) {
  return {
    officeStartTime: shortTime(s.officeStartTime),
    officeEndTime: shortTime(s.officeEndTime),
    gracePeriodMinutes: s.gracePeriodMinutes,
    lunchStartTime: shortTime(s.lunchStartTime),
    lunchEndTime: shortTime(s.lunchEndTime),
  };
}

// ─── Away time (manual + auto idle) ─────────────────────────────────────────

async function listAwayItems(
  actor: User,
  target: User,
  from: string,
  to: string,
): Promise<AwayItem[]> {
  const [manual, idle] = await Promise.all([
    db
      .select()
      .from(awayEntries)
      .where(
        and(
          eq(awayEntries.organizationId, actor.organizationId),
          eq(awayEntries.userId, target.id),
          gte(awayEntries.entryDate, from),
          lte(awayEntries.entryDate, to),
        ),
      ),
    db
      .select({
        id: timeEntries.id,
        entryDate: timeEntries.entryDate,
        startTime: timeEntries.startTime,
        endTime: timeEntries.endTime,
        durationSeconds: timeEntries.durationSeconds,
        description: timeEntries.description,
      })
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.organizationId, actor.organizationId),
          eq(timeEntries.userId, target.id),
          eq(timeEntries.isIdle, true),
          gte(timeEntries.entryDate, from),
          lte(timeEntries.entryDate, to),
        ),
      ),
  ]);

  // Anyone allowed to view this user's away time may delete their manual entries
  // (self / manager of the user / admin, §2) — resolveViewableUser already checked that.
  const items: AwayItem[] = [
    ...manual.map(
      (e): AwayItem => ({
        id: e.id,
        kind: 'manual',
        userId: e.userId,
        entryDate: e.entryDate,
        startTime: e.startTime.toISOString(),
        endTime: e.endTime.toISOString(),
        durationSeconds: e.durationSeconds,
        reason: e.reason,
        notes: e.notes,
        canDelete: true,
      }),
    ),
    ...idle.map(
      (e): AwayItem => ({
        id: e.id,
        kind: 'idle',
        userId: target.id,
        entryDate: e.entryDate,
        startTime: e.startTime?.toISOString() ?? null,
        endTime: e.endTime?.toISOString() ?? null,
        durationSeconds: e.durationSeconds,
        reason: null,
        notes: e.description || null,
        canDelete: false,
      }),
    ),
  ];
  // Newest day first; within a day, chronological.
  return items.sort(
    (a, b) =>
      b.entryDate.localeCompare(a.entryDate) ||
      (a.startTime ?? '').localeCompare(b.startTime ?? ''),
  );
}

export async function listAway(
  actor: User,
  target: User,
  from: string,
  to: string,
): Promise<AwayList> {
  const items = await listAwayItems(actor, target, from, to);
  const sum = (kind: AwayItem['kind']) =>
    items.filter((i) => i.kind === kind).reduce((s, i) => s + i.durationSeconds, 0);
  return {
    userId: target.id,
    timezone: target.timezone,
    from,
    to,
    items,
    totals: { manualSeconds: sum('manual'), idleSeconds: sum('idle') },
  };
}

// ─── Today (Time Clock) ─────────────────────────────────────────────────────

export async function getTodayAttendance(user: User, now = new Date()): Promise<TodayAttendance> {
  const date = todayDateKey(user.timezone, now);
  const [settings, records, holiday, away] = await Promise.all([
    getOrgAttendanceSettings(user.organizationId),
    listRecordItems(user.organizationId, user.id, date, date),
    isHolidayOn(user.organizationId, date),
    listAwayItems(user, user, date, date),
  ]);
  const record = records[0] ?? null;

  const activity: ActivityEvent[] = [];
  if (record?.clockInAt) activity.push({ type: 'clock_in', at: record.clockInAt, label: 'Clocked in' });
  if (record?.clockOutAt) {
    activity.push({ type: 'clock_out', at: record.clockOutAt, label: 'Clocked out' });
  }
  for (const a of away) {
    const label = a.kind === 'idle' ? 'Idle' : `Away (${a.reason ?? 'other'})`;
    if (a.startTime) activity.push({ type: 'away_start', at: a.startTime, label: `${label} started` });
    if (a.endTime) activity.push({ type: 'away_end', at: a.endTime, label: `${label} ended` });
  }
  activity.sort((a, b) => b.at.localeCompare(a.at));

  return {
    date,
    timezone: user.timezone,
    record,
    isWorkingDay: isWorkingDay(date, user.workingDays),
    holiday: holiday ?? null,
    office: officeInfo(settings),
    expectedSeconds: expectedWorkSeconds(settings),
    awaySeconds: away.reduce((s, a) => s + a.durationSeconds, 0),
    activity,
  };
}

// ─── Calendar ───────────────────────────────────────────────────────────────

export async function getAttendanceCalendar(
  actor: Actor,
  target: User,
  month: string,
  now = new Date(),
): Promise<AttendanceCalendar> {
  const { from, to } = monthRange(month);
  const today = todayDateKey(target.timezone, now);
  const [records, holidayList, canCorrect] = await Promise.all([
    listRecordItems(target.organizationId, target.id, from, to),
    listHolidaysInRange(target.organizationId, from, to),
    canCorrectAttendance(actor, target.id),
  ]);

  const days = buildCalendarDays({
    month,
    today,
    workingDays: target.workingDays,
    records,
    holidays: holidayList,
    joinedDate: toDateKey(target.joinedAt, target.timezone),
  });

  const summary: AttendanceCalendar['summary'] = {
    present: 0,
    late: 0,
    absent: 0,
    half_day: 0,
    holiday: 0,
    weekend: 0,
    pending: 0,
  };
  for (const d of days) if (d.status) summary[d.status] += 1;

  return {
    month,
    today,
    user: {
      id: target.id,
      name: target.fullName || target.email,
      timezone: target.timezone,
      workingDays: target.workingDays,
    },
    canCorrect,
    days,
    summary,
  };
}
