# Attendance Module — FocusTracker

## 1. Overview
Tracks daily attendance: clock in/out, calendar view, auto absence,
away time (manual + auto idle).

**Module Owner:** Attendance
**Primary Users:** All (self), Manager (team), Admin (all + config)
**Data Sources:** `attendance_records`, `away_entries`, `holidays`, `users`, `time_entries` (idle)

## 2. Roles & Permissions
| Action | Employee | Manager | Admin |
|---|---|---|---|
| Clock in/out self | ✅ | ✅ | ✅ |
| View own attendance | ✅ | ✅ | ✅ |
| View team attendance | ❌ | ✅ | ✅ |
| Correct own attendance | ❌ (request) | ✅ (team) | ✅ |
| Add away entry (own) | ✅ | ✅ | ✅ |
| Add away entry (others) | ❌ | ✅ (team) | ✅ |
| Set office hours | ❌ | ❌ | ✅ |
| Manage holidays | ❌ | ❌ | ✅ |

## 3. Core Concepts

### Attendance Record
One row per user per day. Created on first clock-in OR auto-created by
end-of-day cron for absences.

### Clock In / Clock Out
Manual buttons. User clicks "Clock In" → creates/updates today's record.
"Clock Out" → sets `clock_out_at`.

### Status
- `present` — normal
- `late` — clock_in > office_start + grace_period
- `absent` — no clock-in by end of day
- `half_day` — worked < half of expected hours
- `holiday` — admin-defined holiday
- `weekend` — non-working day per user's `working_days`

### Lunch Auto-Deduction
If `clock_in < lunch_start` AND `clock_out > lunch_end` → deduct lunch
duration from `total_worked_seconds`.

### Away Time
Two types:
1. **Auto idle** (from Desktop Agent) — lives in `time_entries` with `is_idle = true`
2. **Manual away** — lives in `away_entries` (break, meeting, personal)

Attendance Away Time view shows both combined.

## 4. Sub-modules

### 4.1 Calendar
Monthly grid view. Each day cell shows:
- Status color (green=present, yellow=late, red=absent, gray=weekend, blue=holiday)
- Clock-in / out times
- Total worked hours
- Click → day detail drawer

**Manager view:** team member selector + their calendar.

### 4.2 Time Clock
Live clock-in/out widget + today's status.
- Big clock display (current time in user TZ)
- Clock In / Clock Out buttons
- Today's summary: worked hours so far, break time, expected remaining
- Recent activity feed (clock-in, clock-out)

### 4.3 Away Time
Table of today's + historical away entries.
- Auto idle (from agent) shown in gray
- Manual entries shown in blue with reason
- Add manual entry button (dialog)
- Filter: date range, type (auto/manual), reason

## 5. Database Tables
- `attendance_records` (see schema)
- `away_entries`
- `holidays`

## 6. API Endpoints

| Method | Endpoint | Purpose | Roles |
|---|---|---|---|
| POST | `/api/attendance/clock-in` | Clock in | All (self) |
| POST | `/api/attendance/clock-out` | Clock out | All (self) |
| GET | `/api/attendance/today` | Today's record + status | All (self) |
| GET | `/api/attendance/calendar?month=YYYY-MM&userId?` | Month records | Role-scoped |
| GET | `/api/attendance/day/:date?userId?` | Single day detail | Role-scoped |
| PATCH | `/api/attendance/:id` | Correct record | Manager (team), Admin |
| POST | `/api/attendance/away` | Add manual away entry | All (self) |
| DELETE | `/api/attendance/away/:id` | Delete manual away | All (self), Manager, Admin |
| GET | `/api/attendance/away?date&userId` | List away entries | Role-scoped |
| GET | `/api/attendance/holidays?year` | List holidays | All |
| POST | `/api/attendance/holidays` | Create holiday | Admin |
| DELETE | `/api/attendance/holidays/:id` | Delete holiday | Admin |

### POST /api/attendance/clock-in
Body: `{}` (uses current user + now)
- If today's record exists with `clock_in_at` set → 409 "Already clocked in"
- Else create/update: `clock_in_at = now()`, status = `present` or `late`
- Late calc: if `clock_in_at` > `office_start_time + grace_period` → status = `late`, `late_minutes` set

### POST /api/attendance/clock-out
- If no clock_in → 400 "Clock in first"
- If already clocked out → 409
- Set `clock_out_at = now()`, compute `total_worked_seconds` (minus lunch if applicable)

### GET /api/attendance/calendar
- Month param `YYYY-MM`
- Role-scoped: Employee → self only; Manager → team; Admin → all
- Returns: array of day records + holidays + weekends for the month

## 7. UI Pages & Components

**Pages:**
- `/attendance` — Calendar (default tab)
- `/attendance/time-clock`
- `/attendance/away-time`

**Components:**
- `AttendancePage` — tabs wrapper
- `CalendarView` — monthly grid (custom build)
- `CalendarDayCell` — colored status + tooltip
- `CalendarDayDrawer` — day detail (clock times, worked, away)
- `UserSelector` — for Manager/Admin to switch user
- `TimeClockWidget` — big clock + buttons
- `TodaySummaryCard` — worked hours, break time, expected remaining
- `AwayTimeTable` — table of away entries
- `AwayEntryDialog` — add manual away
- `AwayTypeBadge` — auto vs manual
- `HolidayManagerDialog` — Admin (list, add, delete)

## 8. Business Logic

### Clock-In Rules
1. Check user is active.
2. Check today is a working day for user (`working_days` includes today's weekday).
   - If weekend → allow but mark status `present` (v1).
3. If today is a holiday → allow, status = `present`.
4. Create/update `attendance_records` for `(user_id, record_date=today)`.
5. Compute late based on org's `office_start_time + grace_period`.
6. Return record.

### Clock-Out Rules
1. Record must have `clock_in_at` and no `clock_out_at`.
2. Set `clock_out_at`, compute `total_worked_seconds`:

gross = clock_out - clock_in
lunch_overlap = overlap(gross, [lunch_start, lunch_end])
net = gross - lunch_overlap

3. If `net < half_of_expected` → status = `half_day`.
4. Return record.

### Auto-Absence (end-of-day cron)
Runs daily at 23:59 org timezone (Vercel Cron).
For each active user on a working day:
- If no record → create with status `absent`
- If record exists but no `clock_out` → auto clock-out at `office_end_time` with `notes = 'auto'`

v1: manual run via admin button in settings. Cron in v2.

### Away Entry Rules
- Manual entry: `start_time < end_time`, no overlap with other away entries for same user same day.

### Calendar Computation
1. Fetch `attendance_records` for month + user.
2. Fetch `holidays` for month.
3. Compute working days from user's `working_days` (default Mon-Fri).
4. Fill missing days:
- Holiday → status `holiday`
- Weekend → status `weekend`
- Working day, past, no record → status `absent` (computed, not stored)
- Working day, today, no record → no status (pending)
- Future day → no status

### Corrections (Manager/Admin)
- PATCH sets `corrected_by = current user` + audit log.
- Can change clock-in/out/status.
- Employee notified (in-app notification type: `attendance_corrected`).

## 9. Edge Cases
| Case | Behavior |
|---|---|
| Clock in on weekend | Allowed, status `present` |
| Clock in on holiday | Allowed, status `present` |
| Clock out before clock in | 400 |
| Double clock-in | 409 |
| User timezone change | New records use new TZ |
| Lunch not taken (short day) | No deduction if lunch window not covered |
| Manual away overlaps attendance absence | Allowed |
| Delete away entry same day | Allowed |
| Holiday added retroactively | Calendar recomputes |
| Manager corrects own record | Blocked (must use Admin) |

## 10. Validation (Zod)
```ts
export const awayEntrySchema = z.object({
entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
startTime: z.string().datetime(),
endTime: z.string().datetime(),
reason: z.enum(['break', 'meeting', 'personal', 'other']),
notes: z.string().max(200).optional(),
}).refine(d => new Date(d.endTime) > new Date(d.startTime), { message: 'End must be after start' });

export const holidaySchema = z.object({
name: z.string().min(2).max(80),
date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
isRecurringYearly: z.boolean().default(false),
});

export const attendanceCorrectionSchema = z.object({
clockInAt: z.string().datetime().nullable(),
clockOutAt: z.string().datetime().nullable(),
status: z.enum(['present', 'late', 'absent', 'half_day', 'holiday']),
notes: z.string().max(300).optional(),
});

11. Deliverables Checklist
□ API routes: clock-in, clock-out, today, calendar, day, corrections, away CRUD, holidays
□ Cron-ready endpoint: /api/attendance/finalize-day (manual trigger v1)
□ CalendarView with status colors
□ CalendarDayDrawer
□ TimeClockWidget with live clock
□ AwayTimeTable + AwayEntryDialog
□ Holiday management (admin)
□ Status computation helpers (late, half_day, absent)
□ Seed: attendance for current week + 1 holiday
□ Org settings dependency: office_start/end, grace, lunch, working_days

