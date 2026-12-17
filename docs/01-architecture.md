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

### Clerk ↔ Supabase (native third-party auth integration)
- Uses Clerk's **native Supabase integration** (Clerk → Integrations → Supabase;
  Supabase → Authentication → Third-party auth → Clerk). **No custom JWT template.**
- Clerk session token (v2) carries the active org under `o`: org ID = `auth.jwt() -> 'o' ->> 'id'`.
- Clerk adds `role: authenticated` so Supabase maps the request to the `authenticated` role.

### Supabase RLS (Every Table) — safety net only
- **Drizzle connects as the `postgres` role (DATABASE_URL) and BYPASSES RLS.**
  RLS only protects direct Supabase client access (rare in this app).
- Therefore **every Drizzle query must filter by `organization_id` explicitly.**
- Policies live in `drizzle/migrations/0001_rls.sql`:
```sql
ALTER TABLE time_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_isolation" ON time_entries
  AS PERMISSIVE FOR ALL TO authenticated
  USING (organization_id = ((select auth.jwt()) -> 'o' ->> 'id'))
  WITH CHECK (organization_id = ((select auth.jwt()) -> 'o' ->> 'id'));

-- organizations has no organization_id column:
--   USING (id = ((select auth.jwt()) -> 'o' ->> 'id'))
```
Every table (except `organizations`) has `organization_id TEXT NOT NULL` + this policy.

2. Roles
Admin — full access

Manager — team-level access

Employee — self-only access

Role source of truth: **DB `users.role`** (read by `getCurrentUser()`).
Clerk org roles (`org:admin`, `org:manager`, `org:employee`) are kept in sync
(Clerk → DB on membership creation via webhook; app → Clerk API on role change)
and are only for Clerk dashboard display. See 03-roles-permissions.md.

Clerk webhook (`app/api/webhooks/clerk/route.ts`, Svix-verified with
`CLERK_WEBHOOK_SECRET`) mirrors users into the `users` table — see
modules/team-users.md §11.


3. Folder Structure


app/
  (auth)/
    sign-in/[[...sign-in]]/page.tsx
    sign-up/[[...sign-up]]/page.tsx
    select-org/page.tsx            (signed in but no active org → middleware redirects here)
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
    webhooks/
      clerk/route.ts               (Clerk → users mirror, Svix-verified, public route)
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
    schema/                        (domain grouping — see 02-database-schema.md)
      index.ts                     (re-exports all)
      columns.ts                   (shared column builders)
      users.ts                     (organizations + users)
      projects.ts                  (projects + project_members + tasks)
      time.ts                      (timesheets + time_entries)
      activities.ts                (activity_categories + category_rules + activity_samples + screenshots)
      attendance.ts                (attendance_records + away_entries + holidays)
      notifications.ts             (notifications + audit_logs)
      agent.ts                     (agent_auth_requests, agent_devices)
  auth.ts                          (session helpers: requireAuth, getCurrentUser)
  permissions.ts                   (requireRole, isDirectReport, canViewUser, canApproveTimesheet)
  errors.ts                        (Unauthenticated/Forbidden/NotFound errors + errorResponse)
  notifications.ts                 (createNotification helpers)
  clerk-sync.ts                    (Clerk → DB mirror logic, used by webhook + seed)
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
  migrations/                      (0000_init.sql, 0001_rls.sql, ...)
  drizzle.config.ts

scripts/
  seed.ts                          (pnpm db:seed — idempotent)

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
  → device login: POST /api/agent/auth/start → user approves at /desktop-login → GET /api/agent/auth/poll returns tokens
  → POST /api/agent/sync with `Authorization: Bearer <access token>` (the only accepted credential)
    → hash token, look up a non-revoked, unexpired agent_devices row → userId + orgId (else 401 { error: 'Unauthorized' })
    → validate payload (Zod)
    → upsert activity samples, screenshots meta
    → return 200

    Agent auth is exclusively browser device login (Bearer access token + rotating refresh token), NOT Clerk session. Devices are managed under Settings → Desktop Agent → Connected Devices. See computer-activities module.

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

Display: users.timezone (default Asia/Karachi). Client components call useUserTimeZone() (components/providers/timezone-provider.tsx) and format with formatIsoInTZ. Never use date-fns format() or toLocaleString() on a timestamp — they use the runtime's timezone (UTC on the server).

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
AGENT_API_KEY_SECRET=          # HMAC secret for device access/refresh token hashes
NEXT_PUBLIC_SITE_URL=          # api_url in the agent ZIP (default: request origin)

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
