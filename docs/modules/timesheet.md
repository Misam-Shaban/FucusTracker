# TimeSheet Module — FocusTracker

## 1. Overview

TimeSheet module FocusTracker ka core hai. Yeh users ko apna waqt
record karne, organize karne, submit karne aur (managers ke liye)
approve karne ki facility deta hai. Baaki saare modules (Reports,
Billing, Dashboard) isi module ke data par depend karte hain.

**Module Owner:** Track
**Primary Users:** Employee (record), Manager (approve), Admin (oversight)
**Data Flow:** User input → Time Entries → Weekly Timesheet → Approval → Reports

---

## 2. Roles & Permissions

| Action | Employee | Manager | Admin |
|---|---|---|---|
| Apni time entries create/edit/delete (unsubmitted) | ✅ | ✅ | ✅ |
| Apni time entries edit (submitted) | ❌ (needs unlock) | ✅ | ✅ |
| Apni timesheet submit karna | ✅ | ✅ | ✅ |
| Apni timesheet approve karna | ❌ | ❌ | ❌ |
| Team members ki timesheet dekhna | ❌ | ✅ | ✅ |
| Team timesheet approve/reject | ❌ | ✅ | ✅ |
| Kisi ki bhi entry edit karna | ❌ | ✅ (team only) | ✅ (all) |
| Unlock submitted entries | ❌ | ✅ (team only) | ✅ (all) |
| Overtime dekhna (sab) | Sirf apni | Team | Sab |

**Note:** Manager khud apni timesheet approve nahi kar sakta —
uski approval Admin karega (ya koi doosra Manager jise Admin
assign kare — future feature).

---

## 3. Core Concepts

### 3.1 Time Entry
Ek individual record — "user ne kis waqt, kis project/task par, kitna
kaam kiya."

### 3.2 Timesheet (Weekly)
Ek user ke ek hafte (Mon–Sun) ki saari time entries ka collection.
Yeh **submit** hota hai aur **approve** hota hai. Timesheet khud
entries ka container hai — alag table nahi, balki entries ka
`week_start_date` + `status` ke zariye group hai.

### 3.3 Status Lifecycle
DRAFT → SUBMITTED → APPROVED
↘ REJECTED → (wapas DRAFT)


- **DRAFT:** Entries editable. User apna waqt bhar raha hai.
- **SUBMITTED:** User ne submit kar diya. Entries locked (employee ke liye).
- **APPROVED:** Manager ne approve kiya. Final. Sirf Admin unlock kar sakta hai.
- **REJECTED:** Manager ne reject kiya (reason ke saath). Wapas DRAFT ban jata hai.

### 3.4 Source (Entry Kahan Se Aayi)

- `manual` — user ne form se daali
- `timer` — Start/Stop button se
- `desktop_agent` — desktop app se automatic
- `imported` — future (CSV import)

### 3.5 Away/Idle Entries

Desktop agent jab idle detect karega, toh woh ek **special entry**
banayega jisme `project_id = null`, `source = 'desktop_agent'`,
`is_idle = true`. User isay:
- kisi project mein convert kar sakta hai (edit),
- delete kar sakta hai,
- ya aise hi chhod sakta hai (non-billable time).

Yeh entries timesheet ke total hours mein count nahi hongi
jab tak user unhe convert/assign na kare.

---

## 4. User Stories

### Employee
1. **US-01:** Main din ke dauran multiple projects par kaam karta hoon.
   Mujhe har entry alag add karne ki facility chahiye (start/end time ya duration).
2. **US-02:** Main bhool jata hoon timer start karna. Mujhe baad mein
   manual entry add karne ki facility chahiye.
3. **US-03:** Main hafta khatam hone par apni timesheet submit kar sakoon.
4. **US-04:** Mujhe weekly grid mein dekhna hai ke kis din kitne ghante
   kis project par lage, aur total kitna hua.
5. **US-05:** Agar main bhool kar koi entry galat daal doon, toh submit
   se pehle edit/delete kar sakoon.
6. **US-06:** Desktop agent se aayi "Away" time mujhe dikhe, aur main
   usay project mein convert ya delete kar sakoon.

### Manager
1. **US-07:** Mujhe apni team ki submitted timesheets dikhein, approve/reject kar sakoon.
2. **US-08:** Reject karte waqt main reason likh sakoon.
3. **US-09:** Main kisi employee ki submitted entry unlock kar sakoon
   agar usne galti ki ho.
4. **US-10:** Main team ka weekly total aur overtime dekh sakoon.

### Admin
1. **US-11:** Main kisi bhi user ki timesheet dekh, edit, unlock, aur
   approve kar sakoon.
2. **US-12:** Main company-wide weekly hours ka overview dekh sakoon.

---

## 5. Database Schema (Drizzle ORM + Supabase)

### 5.1 `time_entries` Table

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `organization_id` | text | Clerk org_id |
| `user_id` | text | Clerk user ID (`sub`) |
| `project_id` | uuid FK → projects | nullable (idle entries ke liye) |
| `task_id` | uuid FK → tasks | nullable |
| `entry_date` | date | kis din ki entry hai (YYYY-MM-DD) |
| `start_time` | timestamptz | nullable (agar sirf duration di ho) |
| `end_time` | timestamptz | nullable |
| `duration_seconds` | integer | always calculated/stored |
| `description` | text | max 500 chars |
| `is_billable` | boolean | default false |
| `is_idle` | boolean | default false (desktop away time) |
| `source` | enum: `manual`, `timer`, `desktop_agent`, `imported` | |
| `week_start_date` | date | Monday of that week (computed, stored for fast queries) |
| `created_at` | timestamptz | default now |
| `updated_at` | timestamptz | default now, on update |

**Indexes:**
- `(user_id, week_start_date)` — timesheet fetch ke liye
- `(organization_id, week_start_date)` — admin/manager views
- `(user_id, entry_date)` — daily view

**Constraint (application-level):**
- Ek user ke ek din ki entries overlap nahi kar sakti (start/end).
- `duration_seconds` = `end_time - start_time` (agar dono diye hain).
- Sirf ek `source = 'timer'` aur `end_time IS NULL` entry per user
  (active timer rule).

**Note on `organization_id`:** Clerk org IDs text hote hain
(jaise `org_xxxxx`), UUID nahi. Isliye column type `text` rakhein.

### 5.2 `timesheets` Table (Weekly Container)

Entries ke andar status rakhna complex ho jata hai (ek hafte ki 40
entries ka status separately manage karna). Isliye ek **wrapper
table** behtar hai:

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `organization_id` | text | Clerk org ID |
| `user_id` | text | Clerk user ID |
| `week_start_date` | date | Monday |
| `status` | enum: `draft`, `submitted`, `approved`, `rejected` | |
| `submitted_at` | timestamptz | nullable |
| `approved_by` | text | nullable |
| `approved_at` | timestamptz | nullable |
| `rejection_reason` | text | nullable |
| `total_seconds` | integer | denormalized weekly total |
| `created_at`, `updated_at` | timestamptz | |

**Constraint:** `UNIQUE (user_id, week_start_date)` — ek user ka ek
hafte mein ek hi timesheet.

**Note:** `time_entries.status` column ko hata dein — status
`timesheets` table par rahega. Har entry ka effective status =
uske hafte ke timesheet ka status. Yeh simpler aur consistent hai.

### 5.3 Relationships
users (Clerk) 1────M timesheets
users (Clerk) 1────M time_entries
timesheets 1────M time_entries (week_start_date se logical link)
projects 1────M time_entries
projects 1────M tasks
tasks 1────M time_entries

---

## 6. API Contracts (Next.js Route Handlers / Server Actions)

Sab endpoints Clerk ke through authenticated hain. `organization_id`
Clerk session se aata hai — client kabhi bhi `organization_id` bhej
kar doosri org ka data access nahi kar sakta.

### 6.1 Time Entries

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/time-entries?weekStart=YYYY-MM-DD` | Apni weekly entries |
| `GET` | `/api/time-entries?date=YYYY-MM-DD` | Apni daily entries |
| `POST` | `/api/time-entries` | Nayi entry |
| `PATCH` | `/api/time-entries/:id` | Entry edit |
| `DELETE` | `/api/time-entries/:id` | Entry delete |

**POST `/api/time-entries` Request Body (Zod schema):**
```ts
{
  projectId?: string | null,
  taskId?: string | null,
  entryDate: string,        // YYYY-MM-DD
  startTime?: string,       // ISO 8601 (optional agar duration ho)
  endTime?: string,         // ISO 8601
  durationSeconds?: number, // agar start/end na ho
  description: string,      // max 500
  isBillable: boolean,
  source: 'manual' | 'timer' | 'desktop_agent'
}


Validation rules:

startTime aur endTime dono ho → durationSeconds compute karo

Sirf durationSeconds ho → theek hai (open entry)

Koi bhi na ho → error

endTime > startTime zaroori

Overlap check: same user, same date, koi existing entry
overlapping ho toh 409 Conflict with details

entryDate future date nahi ho sakti (max today)

entryDate current week se 8 hafte purani nahi ho sakti (admin
override ke saath exception — future)

6.2 Timer
Method	Endpoint	Purpose
POST	/api/timer/start	Naya timer start (project/task + description)
POST	/api/timer/stop	Chal raha timer stop, entry create
GET	/api/timer/active	Current active timer (agar koi)
Rule: POST /api/timer/start jab active timer ho toh 400
Bad Request — "Pehle current timer stop karein."

6.3 Timesheet (Weekly)
Method	Endpoint	Purpose
GET	/api/timesheets/:weekStart	Apni ya team ki weekly timesheet (role-based)
POST	/api/timesheets/:weekStart/submit	Submit for approval
POST	/api/timesheets/:weekStart/approve	Manager/Admin approve
POST	/api/timesheets/:weekStart/reject	Manager/Admin reject (reason zaroori)
POST	/api/timesheets/:weekStart/unlock	Manager/Admin unlock


Submit rules:

Sirf draft ya rejected timesheet submit ho sakti hai

Kam az kam 1 entry honi chahiye

Zero-duration entries ignore hongi

submitted_at = now()

Approve/Reject rules:

Sirf submitted timesheet par

Manager apni khud ki timesheet approve nahi kar sakta

Reject par rejection_reason zaroori

Reject par timesheet wapas draft par chali jati hai

Unlock rules:

Sirf submitted ya approved par

Status wapas draft

Audit log mein record hoga

6.4 Manager Views
Method	Endpoint	Purpose
GET	/api/team/timesheets?weekStart=YYYY-MM-DD	Team ki sab weekly timesheets (Manager/Admin)
GET	/api/team/timesheets/:userId/:weekStart	Ek user ki detailed timesheet

7. UI Pages & Components

7.1 Pages (Next.js App Router)

app/
  (dashboard)/
    track/
      timesheet/
        page.tsx                    → Weekly grid (default: current week)
        day/[date]/page.tsx         → Daily list view
      timer/
        page.tsx                    → Active timer screen (widget ka full page)
    team/
      timesheets/
        page.tsx                    → Manager: team overview
        [userId]/[weekStart]/page.tsx → Manager: detailed view


        7.2 Components (shadcn/ui + custom)
Page-Level:


TimesheetWeekGrid — main grid (rows = projects/tasks, cols = Mon–Sun)

TimesheetWeekToolbar — week navigation (prev/next/today), submit button, status badge

TimesheetWeekTotals — daily totals + weekly total + overtime highlight

DailyEntryList — single day ki entries (with edit/delete inline)

TimerWidget — top-right fixed widget (Start/Stop/Pause + elapsed)

EntryFormDialog — manual entry add/edit form (modal)

IdleEntriesPanel — Away entries list with "Convert / Delete" actions

ApprovalPanel — Manager ke liye (Approve/Reject/Unlock buttons + reason input)

TeamTimesheetTable — Manager view (rows = team members, cols = status, hours, actions)

Sub-Components:

ProjectTaskSelector — dropdown (project → task, cascading)

DurationInput — start/end time ya duration toggle

BillableToggle — billable/non-billable switch

WeekNavigator — arrows + date range label

StatusBadge — draft/submitted/approved/rejected

7.3 State Management
Server state: TanStack Query (useQuery, useMutation)

Query keys: ['timesheet', weekStart], ['team-timesheets', weekStart], ['active-timer']

Client state: React useState (form state), React Hook Form + Zod

Live timer: Client-side setInterval for display; server par actual entry tabhi banti hai jab stop ho

Auto-refresh: Team view mein TanStack Query refetchInterval: 30000 (30s polling)

7.4 UI Behavior (Key Points)
Weekly grid: Har cell click par EntryFormDialog khule with
prefilled project (row) aur date (col).

Grid view modes: "By Project" (default) aur "By Task" toggle.

Timer widget: Sab pages par visible (agar user logged in hai
aur Dashboard layout mein hai).

Unsaved changes: Form dialog band karne se pehle confirm.

Submit button: Sirf draft/rejected par visible; submit ke
baad "Submitted — waiting for approval" banner.

Rejected banner: Rejection reason ke saath, edit mode on.

Overtime: Daily 8h+ aur weekly 40h+ text-amber-600 + icon.

Idle entries: Alag card mein, amber border, "Convert" aur
"Delete" buttons. Ye entries grid mein alag icon ke saath dikhengi.

8. Business Logic & Rules
8.1 Entry Creation
User form bharta hai (EntryFormDialog ya timer stop).

Client-side Zod validation.

Server Action / API par dobara Zod validation.

Overlap check → 409 agar conflict.

Duration compute (agar start/end hain).

Week Monday compute (week_start_date).

timesheet record upsert (draft) — agar nahi bana toh bana do.

time_entries insert.

TanStack Query invalidate: ['timesheet', weekStart], ['active-timer'].

8.2 Timer Logic
POST /api/timer/start:

Check: already active timer? → 400.

Insert entry with start_time = now(), end_time = null,
duration_seconds = 0, source = 'timer'.

Return active timer ID.

POST /api/timer/stop:

Check: active timer exist? → 404 agar nahi.

end_time = now(), compute duration_seconds.

Agar duration < 60 seconds → user ko discard option do (chhoti entry skip).

Update entry.

Page reload: Active timer server se fetch hota hai (GET /api/timer/active), client-side elapsed time start_time se compute hota hai.

8.3 Submission
User "Submit Timesheet" click kare.

Confirmation dialog: "This week: X entries, Y hours. Submit?"

Server checks:

timesheet.status in draft/rejected.

At least 1 non-idle entry.

timesheet.status = 'submitted', submitted_at = now().

Saari entries locked (employee ke liye draft check hata do —
permission check timesheet.status se aaye, entry ke andar se nahi).

Manager ko notify (in-app badge).

8.4 Approval
Manager team view kholta hai.

Submitted timesheets dikhte hain.

Approve → status approved, approved_by, approved_at.

Reject → reason zaroori → status rejected → employee ke liye wapas editable.

8.5 Unlock
Manager/Admin kisi submitted/approved entry ko unlock kar sakta hai.

timesheet.status = 'draft', submitted_at = null, approved_at = null.

Audit log entry create ho.

8.6 Idle Entry Handling
Desktop agent se aane wali entries is_idle = true, project_id = null.

User "Convert" par → EntryFormDialog khule, prefilled times, user project/task select kare → is_idle = false, project_id set.

User "Delete" par → hard delete (v1).

Idle entries timesheet total mein count nahi hoti.

8.7 Week Boundary
Week Monday se start, Sunday tak (ISO 8601 standard).

Timezone: user ka timezone (browser se detect, server par store).

entry_date user ke local date ke hisaab se store hoga.

week_start_date bhi user ke local Monday.

Important: Timezone handling Claude Code ko explicitly batana
hai — date-fns-tz use karein, new Date() se week calculate na karein.

8.8 Overlap Prevention
Server-side check:


SELECT id FROM time_entries
WHERE user_id = $1
  AND entry_date = $2
  AND id != COALESCE($3, '00000000-0000-0000-0000-000000000000')
  AND (
    (start_time < $end_time AND end_time > $start_time)
  )

  9. Edge Cases
Case	Behavior
Midnight cross entry (11 PM – 1 AM)	Allowed. entry_date = start date. week_start_date = start date ka Monday. Duration 2h.
DST transition	date-fns-tz handle karega. Store always UTC, display local.
User timezone change	Purani entries apne original TZ mein rahengi, nayi nayi TZ mein.
Timer chalta hua browser band	Server timer still active. Next login par GET /api/timer/active se wapas dikhega.
Timer chalta hua computer shut down	Same as above. User manually stop karega (agent future mein handle karega).
User delete karta hai jo entry approved week mein hai	Manager unlock pehle zaroori.
Ek hafte mein 0 entries par submit	Allowed — kuch companies mein "0 hours = no work" bhi submit karte hain.
Manager khud ki timesheet approve	Blocked — "Admin se contact karein" message.
Idle entry convert karte waqt overlap	Same 409 conflict handling.
Network failure during submit	Idempotent API — retry safe.
Two tabs open, dono submit karein	Second submit par 409 "Already submitted".
10. Validation Rules (Zod Schemas)

// lib/validations/time-entry.ts
export const timeEntrySchema = z.object({
  projectId: z.string().uuid().nullable(),
  taskId: z.string().uuid().nullable(),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().datetime().nullable(),
  endTime: z.string().datetime().nullable(),
  durationSeconds: z.number().int().min(0).max(86400).nullable(),
  description: z.string().max(500),
  isBillable: z.boolean(),
  source: z.enum(['manual', 'timer', 'desktop_agent', 'imported']),
}).refine(
  (d) => (d.startTime && d.endTime) || d.durationSeconds !== null,
  { message: 'Either start/end time or duration is required' }
).refine(
  (d) => !d.startTime || !d.endTime || new Date(d.endTime) > new Date(d.startTime),
  { message: 'End time must be after start time' }
);

11. Implementation Notes for Claude Code
11.1 Auth & Security
Clerk auth() se userId aur orgId dono nikaalein.

Har DB query mein organization_id filter zaroori.

RLS policy (Supabase): organization_id = auth.jwt()->>'org_id'.

Client kabhi bhi organization_id ya user_id body mein na bheje — server Clerk session se uthaye.

11.2 Server Actions vs API Routes
Mutations (create/edit/delete/submit/approve): Next.js Server Actions.

GET queries (TanStack Query): API Route Handlers.

Server Actions ko 'use server' directive ke saath alag file mein rakhein.

11.3 Timezone
Client: date-fns-tz — user ka TZ browser se Intl.DateTimeFormat().resolvedOptions().timeZone.

Server: Har timestamptz UTC mein store. Week compute karte waqt user TZ convert karein.

Kabhi bhi new Date().getDay() se week start na nikaalein.

11.4 TanStack Query Keys (Consistent)

const qk = {
  timesheet: (weekStart: string) => ['timesheet', weekStart],
  timeEntries: (weekStart: string) => ['time-entries', weekStart],
  activeTimer: () => ['active-timer'],
  teamTimesheets: (weekStart: string) => ['team-timesheets', weekStart],
  teamMemberTimesheet: (userId: string, weekStart: string) =>
    ['team-timesheet', userId, weekStart],
};

11.5 Folder Structure

lib/
  db/
    schema/
      time-entries.ts
      timesheets.ts
      projects.ts
    index.ts           → drizzle client
  validations/
    time-entry.ts
    timesheet.ts
  actions/
    time-entry.actions.ts   ('use server')
    timer.actions.ts
    timesheet.actions.ts
  queries/
    timesheet.queries.ts
  permissions.ts
  week.ts

11.6 Permission Helper

// lib/permissions.ts
export async function canEditEntry(userId: string, orgId: string, entryId: string) {
  // fetch entry + timesheet status
  // employee: status in ['draft', 'rejected']
  // manager: entry.user_id in (my team)
  // admin: always true
}

11.7 Seed Data
3 users: 1 admin, 1 manager, 2 employees

2 projects, har project mein 3 tasks

Current week + pichle week ki sample entries

1 submitted timesheet, 1 approved timesheet, 1 draft

11.8 Deliverables Checklist
□ Drizzle schema + Supabase migration SQL
□ timesheets + time_entries tables
□ RLS policies
□ Zod schemas
□ Server Actions (create/edit/delete/submit/approve/reject/unlock)
□ API routes (GET list, timer start/stop/active)
□ TimesheetWeekGrid + TimesheetWeekToolbar + TimesheetWeekTotals
□ EntryFormDialog + TimerWidget
□ IdleEntriesPanel
□ ApprovalPanel + TeamTimesheetTable
□ Permission helpers
□ Week/timezone helpers
□ Seed data
□ Unit tests for overlap + validation + week compute