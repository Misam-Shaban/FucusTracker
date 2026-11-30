# Architecture

## 1. Auth Flow (Clerk + Supabase)

### Sign-up / Sign-in
1. User visits `/` → Clerk middleware redirects to sign-in if not authenticated.
2. Clerk handles Email/Password, Google, Microsoft SSO.
3. On first sign-in, user joins the organization via Clerk invitation.
   - Admin/Manager invites by email (Clerk Organizations feature).
   - Invitation link → user signs up → auto-joins org.

### Session → Server
- Every server request: `const { userId, orgId, sessionClaims } = await auth();`
- `orgId` = Clerk Organization ID (text, e.g., `org_xxxxx`)
- `userId` = Clerk User ID (text, e.g., `user_xxxxx`)
- Store both in DB as `text` columns (not UUID).
- **Never trust** client-provided `orgId` or `userId`.

### Supabase JWT Template
- Clerk dashboard → JWT Templates → Supabase template.
- Claims included: `sub` (Clerk userId), `role`, `org_id`.
- Supabase verifies JWT → RLS uses `auth.jwt() ->> 'org_id'`.

### Supabase RLS (Every Table)
```sql
-- Enable RLS
ALTER TABLE time_entries ENABLE ROW LEVEL SECURITY;

-- Every row belongs to an org
CREATE POLICY "org_isolation" ON time_entries
  FOR ALL
  USING (organization_id = (auth.jwt() ->> 'org_id'));


  Every table must have organization_id TEXT NOT NULL + this policy.

2. Roles
Admin — full access

Manager — team-level access

Employee — self-only access

Role source: Clerk sessionClaims.role (set via Clerk Dashboard → Roles).
DB mirror optional (for queries). See 03-roles-permissions.md.


3. Folder Structure


app/
  (auth)/
    sign-in/[[...sign-in]]/page.tsx
    sign-up/[[...sign-up]]/page.tsx
  (dashboard)/
    layout.tsx                     (sidebar + header + timer widget)
    page.tsx                       (dashboard home)
    track/
      timesheet/page.tsx
      timesheet/day/[date]/page.tsx
      projects/page.tsx
      projects/[id]/page.tsx
    reports/
      time/page.tsx
      computer-activities/page.tsx
    attendance/
      page.tsx                     (calendar)
      time-clock/page.tsx
      away-time/page.tsx
    team/
      users/page.tsx
      users/[id]/page.tsx
      timesheet-approvals/page.tsx
    settings/
      org/page.tsx                 (admin only)
      profile/page.tsx
  api/
    time-entries/route.ts
    time-entries/[id]/route.ts
    timer/start/route.ts
    timer/stop/route.ts
    timer/active/route.ts
    timesheets/[weekStart]/route.ts
    timesheets/[weekStart]/submit/route.ts
    timesheets/[weekStart]/approve/route.ts
    timesheets/[weekStart]/reject/route.ts
    projects/route.ts
    projects/[id]/route.ts
    reports/time/summary/route.ts
    reports/time/details/route.ts
    reports/activities/summary/route.ts
    reports/activities/sites-apps/route.ts
    reports/activities/categories/route.ts
    reports/activities/screenshots/route.ts
    attendance/clock-in/route.ts
    attendance/clock-out/route.ts
    attendance/calendar/route.ts
    attendance/away-time/route.ts
    users/route.ts
    users/[id]/route.ts
    notifications/route.ts
    notifications/[id]/read/route.ts
    agent/
      sync/route.ts                (Desktop Agent → backend, separate auth)
      config/route.ts              (Agent fetches projects+keywords)
  layout.tsx
  globals.css

components/
  ui/                              (shadcn primitives)
  layout/
    sidebar.tsx
    header.tsx
    timer-widget.tsx
    notification-bell.tsx
  timesheet/
    timesheet-week-grid.tsx
    entry-form-dialog.tsx
    ...
  (per-module folders)

lib/
  db/
    index.ts                       (drizzle client)
    schema/
      users.ts
      organizations.ts
      projects.ts
      tasks.ts
      time-entries.ts
      timesheets.ts
      activity-samples.ts
      screenshots.ts
      activity-categories.ts
      attendance.ts
      notifications.ts
  auth.ts                          (Clerk helpers: getCurrentUser, requireRole)
  permissions.ts
  validations/
    *.ts
  actions/
    *.actions.ts                   ('use server')
  queries/
    *.queries.ts
  week.ts                          (timezone-aware week helpers)
  time.ts                          (duration formatters)
  utils.ts                         (cn, etc.)

hooks/
  use-timer.ts
  use-current-user.ts
  use-user-timezone.ts

types/
  index.ts

drizzle/
  migrations/
  drizzle.config.ts

middleware.ts                      (Clerk middleware)


4. Data Flow Patterns
Pattern A — Mutations (Create/Update/Delete)

Client Component
  → calls Server Action (import from lib/actions)
    → Zod validate
    → permission check (lib/permissions)
    → DB write (drizzle)
    → revalidatePath() / revalidateTag()
    → return { success, data } or { error }
  → onSuccess: queryClient.invalidateQueries(...)

  Use Server Actions for: form submits, timer start/stop, approve/reject, settings save.

Pattern B — Reads (TanStack Query)

Client Component
  → useQuery({ queryKey, queryFn: () => fetch('/api/...').then(r => r.json()) })
    → Route Handler (app/api/...)
      → auth()
      → permission check
      → DB read (drizzle)
      → return JSON

      Use Route Handlers for: list pages, reports, live polling.

Pattern C — Desktop Agent Ingest

Desktop Agent (external)
  → POST /api/agent/sync with agent_api_key (per-user, hashed in DB)
    → verify key → identify userId + orgId
    → validate payload (Zod)
    → upsert activity samples, screenshots meta
    → return 200

    Agent has its own auth (API key), NOT Clerk session. See computer-activities module.

5. TanStack Query Keys (Consistent Naming)

// lib/query-keys.ts
export const qk = {
  me: () => ['me'],
  timesheet: (weekStart: string) => ['timesheet', weekStart],
  timeEntries: (weekStart: string) => ['time-entries', weekStart],
  activeTimer: () => ['active-timer'],
  teamTimesheets: (weekStart: string) => ['team-timesheets', weekStart],
  teamMemberTimesheet: (u: string, w: string) => ['team-timesheet', u, w],
  projects: () => ['projects'],
  project: (id: string) => ['project', id],
  reports: {
    timeSummary: (f: Filters) => ['reports-time-summary', f],
    timeDetails: (f: Filters) => ['reports-time-details', f],
    activitiesSummary: (f: Filters) => ['reports-act-summary', f],
    sitesApps: (f: Filters) => ['reports-sites-apps', f],
    categories: (f: Filters) => ['reports-categories', f],
    screenshots: (f: Filters) => ['reports-screenshots', f],
  },
  attendance: {
    calendar: (m: string) => ['attendance-calendar', m],
    timeClock: (d: string) => ['attendance-clock', d],
    awayTime: (d: string) => ['attendance-away', d],
  },
  users: () => ['users'],
  user: (id: string) => ['user', id],
  notifications: () => ['notifications'],
  settings: { org: () => ['settings-org'] },
};


6. Timezone Handling (CRITICAL — do not skip)
Store: All timestamps as timestamptz (UTC).

User timezone: Detected browser-side via Intl.DateTimeFormat().resolvedOptions().timeZone.

Week boundaries: Compute user-local Monday → convert to UTC for query.

Use: date-fns-tz — fromZonedTime, toZonedTime.

NEVER use new Date().getDay() for week start.

ALWAYS pass timezone from client to server in queries that involve week/date boundaries.

Helper (lib/week.ts):


export function getWeekStart(date: Date, tz: string): Date
export function getWeekRange(weekStart: Date, tz: string): { from: Date; to: Date }
export function toUTC(date: Date, tz: string): Date
export function formatInTZ(date: Date, tz: string, fmt: string): string

7. Error Handling
Server Actions return { success: true, data } | { success: false, error: string, code?: string }.

Throw z.ZodError inside action → catch → return { success: false, error: 'Validation failed', details }.

404s: notFound() from next/navigation.

Auth failures: middleware redirects.

Permission failures: throw ForbiddenError → caught → return 403.

8. Environment Variables

# .env.local
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up

DATABASE_URL=postgresql://...  # Supabase pooler URL
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=     # server-only, for Storage

# Desktop Agent API
AGENT_API_KEY_SECRET=          # used to hash agent keys

# Optional
RESEND_API_KEY=                # v2 (email)

9. Build & Deploy
pnpm dev — local

pnpm build — must pass strict TS

Vercel auto-deploy from main branch

Supabase migrations run via drizzle-kit push (dev) or CI (prod)

10. Testing
Unit tests: Vitest — for lib/week.ts, lib/permissions.ts, validations

Integration tests: manual (v1)

E2E: Playwright (v2)
