import type { CalendarDayStatus, HolidayLike } from '@/lib/attendance';
import type { AttendanceStatus, AwayReason } from '@/lib/db/schema';

/** Attendance API shapes (JSON-safe: instants are ISO strings). */

export type AttendanceRecordItem = {
  id: string;
  userId: string;
  recordDate: string;
  clockInAt: string | null;
  clockOutAt: string | null;
  status: AttendanceStatus;
  lateMinutes: number;
  earlyMinutes: number;
  totalWorkedSeconds: number;
  notes: string | null;
  correctedBy: string | null;
  correctedByName: string | null;
};

export type OfficeHoursInfo = {
  officeStartTime: string; // "09:00"
  officeEndTime: string;
  gracePeriodMinutes: number;
  lunchStartTime: string;
  lunchEndTime: string;
};

export type ActivityEvent = {
  type: 'clock_in' | 'clock_out' | 'away_start' | 'away_end';
  at: string;
  label: string;
};

/** GET /api/attendance/today */
export type TodayAttendance = {
  date: string;
  timezone: string;
  record: AttendanceRecordItem | null;
  isWorkingDay: boolean;
  holiday: HolidayLike | null;
  office: OfficeHoursInfo;
  expectedSeconds: number;
  /** Manual away + auto idle logged today. */
  awaySeconds: number;
  activity: ActivityEvent[];
};

export type CalendarDay = {
  date: string;
  status: CalendarDayStatus;
  isWorkingDay: boolean;
  holiday: HolidayLike | null;
  record: AttendanceRecordItem | null;
};

/** GET /api/attendance/calendar */
export type AttendanceCalendar = {
  month: string;
  today: string;
  user: { id: string; name: string; timezone: string; workingDays: number[] };
  /** Viewer may correct this user's attendance. */
  canCorrect: boolean;
  days: CalendarDay[];
  summary: Record<AttendanceStatus | 'pending', number>;
};

export type AwayItem = {
  id: string;
  kind: 'manual' | 'idle';
  userId: string;
  entryDate: string;
  startTime: string | null;
  endTime: string | null;
  durationSeconds: number;
  reason: AwayReason | null;
  notes: string | null;
  canDelete: boolean;
};

/** GET /api/attendance/away */
export type AwayList = {
  userId: string;
  timezone: string;
  from: string;
  to: string;
  items: AwayItem[];
  totals: { manualSeconds: number; idleSeconds: number };
};

export type HolidayItem = {
  id: string;
  name: string;
  date: string;
  isRecurringYearly: boolean;
};
