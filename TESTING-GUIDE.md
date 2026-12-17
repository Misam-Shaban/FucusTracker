# FocusTracker — Testing Guide

Written for the people who test FocusTracker v1. Test case IDs (for example `TS-05`)
refer to rows in `test-cases.csv`.

---

## 1. Setup

### 1.1 Prerequisites
- Node.js 20+ and pnpm
- A Supabase project (PostgreSQL)
- A Clerk application with **Organizations** turned on
- `curl` for the agent API tests

### 1.2 Environment
Copy `.env.example` to `.env.local` and fill in the values:

| Variable | Where it comes from |
|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk → Configure → API keys |
| `CLERK_WEBHOOK_SECRET` | Clerk → Webhooks → endpoint `/api/webhooks/clerk` → signing secret |
| `DATABASE_URL` | Supabase transaction pooler URI (port 6543) |
| `DIRECT_DATABASE_URL` | Supabase session pooler or direct URI (port 5432), used by drizzle-kit |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase. Server only, never expose it to the browser |
| `AGENT_API_KEY_SECRET` | Any long random string, e.g. `openssl rand -hex 32` |

### 1.3 Install, migrate, seed and run
```bash
pnpm install
pnpm db:migrate      # or: pnpm db:push
pnpm db:seed         # demo org, users, projects, timesheets, attendance, activity data
pnpm dev             # http://localhost:3000
```

**About the seed data:** `pnpm db:seed` creates demo users with synthetic IDs
(`user_seed_*`). **They can't sign in.** They exist so that reports, approvals and
dashboards have data to show. For the agent tests in section 6, get a Bearer token
through device login (see there).

The seeded demo data:

| Seeded user | Role | Reports to |
|---|---|---|
| Ayesha Khan (`ayesha.khan@focustracker.test`) | admin | — |
| Sara Ahmed (`sara.ahmed@focustracker.test`) | manager | — |
| Ali Raza (`ali.raza@focustracker.test`) | employee | Sara |
| Hina Malik (`hina.malik@focustracker.test`) | employee | Sara |

It also seeds 2 projects, 5 timesheets (draft, 2 × submitted, approved, rejected),
4 activity categories with rules, 1 holiday, attendance for the current week (on
time, late, half day, absent), 1 manual away entry, about 6 days of activity
samples, and 1 screenshot metadata row (there is no image file in Storage).

### 1.4 Test accounts you can sign in with
Create **three real Clerk accounts** in the same Clerk organization:

| Test account | Role | Notes |
|---|---|---|
| `qa-admin` | admin | The first admin. Set the role in the Clerk dashboard or the DB |
| `qa-manager` | manager | Invite them as admin from Team → Users |
| `qa-employee` | employee | Invite them as manager or admin, with the manager set to `qa-manager` |

Use a separate browser profile or incognito window for each role so the sessions
don't mix. The webhook must be reachable so that new members appear in `users`. For
local testing, run a tunnel (for example ngrok) to `/api/webhooks/clerk`.

**Where roles come from:** the app reads roles from the DB column `users.role`. Clerk
organization roles are only shown in the Clerk dashboard. If you change a role
directly in the DB, sign out and back in before testing.

---

## 2. Roles and permissions (quick reference)

| Area | Employee | Manager | Admin |
|---|---|---|---|
| Own timesheet: view, edit (draft or rejected), submit | ✅ | ✅ | ✅ |
| Approve team timesheets | ❌ | ✅ (direct reports) | ✅ (everyone) |
| Approve own timesheet | ❌ | ❌ | ✅ (admins only) |
| Unlock team timesheet | ❌ | ✅ | ✅ |
| Projects: create, edit, archive | ❌ | ✅ (own) | ✅ |
| Projects: view | Assigned only | All | All |
| Reports (time and activities) | Self | Self and team | Everyone in the org |
| Attendance: view others, correct records | ❌ | ✅ (team) | ✅ |
| Office hours and holidays | ❌ | ❌ | ✅ |
| Invite users | ❌ | Employees only | Any role |
| Change role, manager or department; deactivate users | ❌ | ❌ | ✅ |
| Org settings and categories | ❌ | ❌ | ✅ |
| Own profile, own agent devices, own notifications | ✅ | ✅ | ✅ |

**Expected error codes:** 401 when not signed in, 403 when the role is wrong,
404 when not found, 400 when validation fails (Zod), and 409 for conflicts
(duplicates, overlaps, already in the target state).

**Last-admin protection:** the org must always keep at least one active admin. Demoting
or deactivating the only active admin must return 403.

---

## 3. Automated tests

```bash
pnpm test          # vitest run (unit tests)
pnpm typecheck     # tsc --noEmit
pnpm lint
pnpm build         # production build must pass
```

What the unit tests cover:

| Test file | What it covers |
|---|---|
| `lib/week.test.ts` | Week start (Monday) and timezone or DST boundaries |
| `lib/timesheet.test.ts` | Overlap detection, durations, submit rules |
| `lib/permissions.test.ts` | `hasRole`, `requireRole`, `canViewUser`, `canApproveTimesheet` |
| `lib/attendance.test.ts` | Late, half day and absent status; lunch deduction |
| `lib/validations/validations.test.ts` | Zod schemas for time entries, projects, users, reports and approvals |
| `lib/validations/settings.test.ts` | Org settings schema (time formats, ranges, pattern limit) |
| `lib/validations/notification.test.ts` | Notification payload validation |
| `lib/agent/device-auth.test.ts` | Device login: token hashing, poll states, refresh rotation, revoking |
| `lib/agent/auth.test.ts` | Agent request auth: Bearer token only; missing/invalid/legacy-header rejections |
| `lib/agent/agent.test.ts` | Device token HMAC hashing, sync schema, category matching |
| `lib/reports/reports.test.ts` | Role-scoped user lists, date range limits, CSV formatting |
| `components/layout/nav-items.test.ts` | Sidebar items shown for each role |

The unit tests don't touch Clerk or Supabase. `tests/stubs/server-only.ts` stubs out
the `server-only` import. All tests must pass, and none may be skipped, before you
start manual testing.

---

## 4. Manual test cases by module

Each section lists the main flows. The full step-by-step list is in `test-cases.csv`.

### 4.1 Dashboard (`/`) — DB-xx
- Each role sees its own layout:
  - Employee: greeting, timer, this week, attendance, recent entries, notifications
  - Manager: pending approvals, team today, team week chart, projects
  - Admin: org snapshot cards, activity feed, orphaned-manager warnings
- Loading shows a skeleton for each card. An error shows the error on that card with a retry button.
- Data refreshes every 60 s.
- The pending timesheet banner shows only on Friday, Saturday and Sunday when the timesheet is a draft.
- Empty states: a new user sees "Get started", a manager with no reports sees "No team members assigned", and no notifications shows "All caught up".

### 4.2 TimeSheet (`/track/timesheet`) — TS-xx
- Weekly grid (Monday to Sunday) and the daily list. Week navigation with prev, next and today.
- Manual entry with start and end time, or with a duration only. Durations are calculated from the times.
- Validation:
  - End must be after start.
  - An entry needs either start and end times or a duration.
  - No future dates.
  - Description at most 500 characters.
  - Overlapping entries return 409.
- Timer:
  - Start, then stop, creates an entry.
  - Starting a second timer returns 400.
  - Stopping with no running timer returns 404.
  - A running timer survives a page reload.
  - Stopping under 60 s offers to discard the entry.
- Submit:
  - Allowed only from draft or rejected.
  - A confirmation dialog shows the total.
  - The entries lock and the manager is notified.
  - A second submit (two tabs) returns 409.
- Rejected weeks show a banner with the reason and become editable again.
- Overtime is highlighted in amber: more than 8 h in a day or more than 40 h in a week.
- Idle (away) entries:
  - Shown in a separate panel.
  - Convert to a project entry, or delete.
  - Not counted in totals.
- Entries can't be added to archived projects.

### 4.3 Projects (`/track/projects`) — PR-xx
- Manager and admin can create projects. The creator becomes the lead.
- The code is optional, 2–8 uppercase letters or digits, and unique per org (a duplicate returns 409). Names can repeat.
- The color must be a hex code. The budget must be a positive whole number. The budget bar turns to a warning at 80 % and red at 100 %.
- Who sees which projects:
  - Employee: assigned projects only.
  - Manager: projects they created or belong to.
  - Admin: all projects.
- Archiving hides the project from the entry dropdown. Existing entries stay.
- Deleting a project that has entries returns 400 "Archive instead".
- Adding a member sends the `project_member_added` notification. Removing a member keeps their past entries.

### 4.4 Reports → Time (`/reports/time`) — RT-xx
- Tabs: Summary (group by project, user or day, with a chart), Details (50 per page, sortable, searchable) and By Day (with drill-down).
- Filters:
  - Date presets and a custom range.
  - Projects, users, billable, and include idle (off by default).
  - Filters are saved in the URL, so a copied link opens the same view.
- Scope by role: employee sees self, manager sees self and team, admin sees everyone. If you add a user you aren't allowed to see to the URL, the server silently drops them.
- Date range errors:
  - `from` later than `to` returns 400.
  - A range over 1 year returns 400.
- CSV export: check the columns, and that durations are decimal hours. More than 10,000 rows returns 400.

### 4.5 Reports → Computer Activities (`/reports/computer-activities`) — CA-xx
- Summary: tracked time vs idle time, productivity pie chart, top apps and top domains.
- Sites & Apps: toggle between apps, sites or both, and filter by category.
- Categories: cards per category; click one to drill down.
- Screenshots:
  - Grouped by date; click for a modal.
  - Images load through signed URLs that expire after 1 h.
  - Seed data has a metadata row but no image file. Expect a placeholder or error state for that row.
  - When an admin turns screenshots off, the "Screenshots disabled by admin" banner shows.
- Role scope is the same as for time reports.

### 4.6 Attendance (`/attendance`) — AT-xx
- Time Clock:
  - Clock in, then out.
  - A second clock-in returns 409.
  - Clocking out without clocking in returns 400.
  - A second clock-out returns 409.
- Late if clock-in is after office start plus the grace period. Half day if net time is under half the expected hours. The lunch window is deducted only when the shift covers it fully.
- Calendar colors: present is green, late is yellow, absent is red, weekend is gray, holiday is blue. Clicking a day opens the day drawer. Managers and admins can switch users.
- Away time:
  - Manual entries take a reason (break, meeting, personal or other).
  - End must be after start, and entries for the same day can't overlap.
  - Agent idle time shows in gray and manual entries in blue.
- Corrections:
  - Managers can correct their team and admins can correct anyone.
  - The employee gets an `attendance_corrected` notification.
  - A manager can't correct their own record.
- Holidays are managed by admins only. Adding one retroactively recalculates the calendar.
- Finalize day (the manual trigger in v1): marks users with no record as absent and auto clocks out open records at office end.

### 4.7 Team → Users (`/team/users`) — US-xx
- Admin sees everyone. Manager sees their direct reports. Employee gets 403 for other users' profiles.
- Invite:
  - Admin can invite any role. Manager can invite only employees; inviting an admin returns 403.
  - Inviting an existing email shows "already invited or member".
  - Once the invite is accepted, the new user appears in the list and admins get a `user_joined` notification.
- Admin edits:
  - Role, manager, department and capacity (1–80 h).
  - Setting a user as their own manager returns 403.
- Self edits: name, phone, avatar and timezone only. Email is read-only.
- Deactivate and reactivate:
  - A deactivated user can't sign in, and their data stays.
  - Deactivating or demoting the last admin returns 403.
  - If a deactivated user was a manager, the admin dashboard shows the orphaned-reports warning.

### 4.8 Team → TimeSheet Approvals (`/team/timesheet-approvals`) — AP-xx
- Employees can't open this page; they're redirected to `/403`.
- Tabs: Pending, Approved, Rejected and All. 20 per page. An overtime badge shows when hours exceed the user's capacity.
- Approve:
  - Approve one timesheet, or bulk approve up to 50.
  - Bulk approve allows partial success and reports `{approved, failed}`.
  - Approving an already-approved timesheet returns 409.
- Reject:
  - A reason is required.
  - With the reason "Other", a note is also required.
- Unlocking moves a submitted or approved timesheet back to draft.
- A manager can't approve their own timesheet: the button is disabled and the API returns 403. The admin queue includes managers' timesheets.
- Each approve, reject or unlock notifies the employee. The History tab lists past decisions.

### 4.9 Settings — ST-xx
- `/settings/org` is for admins only; anyone else is redirected to `/403`. Tabs: General, Attendance, TimeSheet, Screenshots, Categories, Holidays, Agent.
- Validation:
  - Times use the `HH:MM` format, and office end must be after office start.
  - Grace period 0–60 min.
  - Screenshot interval 5–30 min, retention 7–90 days.
  - At most 50 sensitive patterns.
- Categories:
  - Create, edit and delete.
  - Deleting a default category returns 403.
  - Rules match by app, domain or title keyword.
- Profile: name, phone, timezone and avatar. Avatars must be JPG, PNG or WebP and at most 2 MB.
- Desktop Agent devices: a connected device is listed, and revoking it stops its sync with 401.
- There is no API key UI: Settings → Desktop Agent shows only the download, install steps and Connected Devices.

### 4.10 Notifications (header bell) — NT-xx
- The badge shows the unread count, or "99+" above 99. Data refreshes every 30 s.
- The dropdown shows the last 10, with "Mark all as read" and "View all".
- Clicking a notification marks it as read and opens its link. Marking an already-read notification again returns 200 (it's idempotent).
- Each of the 7 active types fires for the right recipient:
  - `timesheet_submitted`, `_approved`, `_rejected` and `_unlocked`
  - `user_joined`
  - `attendance_corrected`
  - `project_member_added`
- Old `agent_key_generated` notifications (from the removed API keys) still render; no new ones are created.
- A user only ever sees their own notifications.

---

## 5. Cross-cutting UI checks
- Every page has loading skeletons, empty states and an error boundary.
- The sidebar shows only the items the signed-in role can use, and typing a forbidden URL redirects to `/403`.
- Times show in the user's timezone. Changing the timezone affects new entries only.
- Toasts (sonner) appear on success and failure of every action.

---

## 6. Desktop Agent API tests (curl)

The agent endpoints accept only `Authorization: Bearer <access token>` from browser device login
(`docs/modules/settings.md` §3.3). Get a token the same way the agent does:

```bash
export BASE=http://localhost:3000
START=$(curl -s -X POST "$BASE/api/agent/auth/start" -H "Content-Type: application/json" -d '{"deviceName":"curl"}')
echo "$START" | jq -r .verificationUrl   # open it, sign in, click "Approve & Connect"
# after approving (tokens are returned once):
export TOKEN=$(curl -s "$BASE/api/agent/auth/poll?deviceCode=$(echo "$START" | jq -r .deviceCode)" | jq -r .accessToken)
```

Access tokens last 1 hour (`POST /api/agent/auth/refresh` with the refresh token rotates them).
`bash e2e/agent/agent-api.sh` runs AG-01 … AG-09 automatically with a fixture-created device.

**AG-01: get the config with a valid token (expect 200)**
```bash
curl -s -i "$BASE/api/agent/config" -H "Authorization: Bearer $TOKEN"
```
Expect `screenshotEnabled`, `screenshotIntervalMinutes`, `sensitivePatterns` and `projectsAndKeywords`.

**AG-02: no token, an invalid token, or the removed `X-Agent-Key` header (expect 401 `{ "error": "Unauthorized" }`)**
```bash
curl -s -i "$BASE/api/agent/config"
curl -s -i "$BASE/api/agent/config" -H "Authorization: Bearer ftat_invalid"
curl -s -i "$BASE/api/agent/config" -H "X-Agent-Key: ftak_legacy"
curl -s -i -X POST "$BASE/api/agent/sync" -H "Content-Type: application/json" -d '{"samples":[]}'
```

**AG-03: sync a valid batch (expect 200 with `accepted: 2`)**
```bash
NOW=$(date -u +%Y-%m-%dT%H:%M:00Z)
PREV=$(date -u -d '-1 minute' +%Y-%m-%dT%H:%M:00Z)
curl -s -i -X POST "$BASE/api/agent/sync" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"samples\":[
        {\"sampleAt\":\"$PREV\",\"activeApp\":\"Code.exe\",\"activeWindowTitle\":\"index.ts\",\"isIdle\":false,\"idleSeconds\":0},
        {\"sampleAt\":\"$NOW\",\"activeApp\":\"chrome.exe\",\"activeWindowTitle\":\"GitHub\",\"activeDomain\":\"github.com\",\"isIdle\":false,\"idleSeconds\":5}
      ]}"
```
Then check Reports → Computer Activities: the samples show up and are given categories by the rules.

**AG-04: send the same `sampleAt` again (expect an upsert, not a duplicate row)**
Re-run AG-03. The row count for that minute must not double.

**AG-05: invalid payloads (expect 400)**
```bash
# idleSeconds out of range (allowed range is 0–60)
curl -s -i -X POST "$BASE/api/agent/sync" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"samples":[{"sampleAt":"2026-12-01T10:00:00Z","activeApp":"Code.exe","activeWindowTitle":"x","isIdle":false,"idleSeconds":120}]}'
# empty activeApp
curl -s -i -X POST "$BASE/api/agent/sync" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"samples":[{"sampleAt":"2026-12-01T10:00:00Z","activeApp":"","activeWindowTitle":"x","isIdle":false,"idleSeconds":0}]}'
# malformed JSON
curl -s -i -X POST "$BASE/api/agent/sync" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{bad'
```

**AG-06: more than 100 samples (expect 400)**
```bash
python3 -c 'import json;print(json.dumps({"samples":[{"sampleAt":"2026-12-01T%02d:%02d:00Z"%(i//60,i%60),"activeApp":"a","activeWindowTitle":"t","isIdle":False,"idleSeconds":0} for i in range(101)]}))' > /tmp/big.json
curl -s -i -X POST "$BASE/api/agent/sync" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data @/tmp/big.json
```

**AG-07: a screenshot over 500 KB is rejected, but the samples in the same batch are still accepted**
Send one valid sample plus one screenshot whose `base64` is larger than the limit. Expect `rejected ≥ 1` and the sample accepted.

**AG-08: a revoked device (expect 401 with "Unauthorized")**
Revoke the device in Settings → Desktop Agent → Connected Devices, then re-run AG-01.

**AG-09: an admin turns screenshots off**
Turn off screenshots in Org Settings, then re-run AG-01. Expect `screenshotEnabled: false`.

**AG-10: the agent endpoints don't accept a Clerk session in place of the token**
Call `/api/agent/sync` from the browser while signed in, without a Bearer token. Expect 401.

---

## 7. Security checks

| ID | Check | How | Expected |
|---|---|---|---|
| SEC-01 | Not signed in | Open `/` or any `/api/*` route in a private window | Redirect to sign-in, or 401 for APIs |
| SEC-02 | Org isolation | Using the DB, insert a row with a different `organization_id`, then query the APIs as admin | That row never appears |
| SEC-03 | Spoofed IDs from the client | Add `organizationId` or `userId` to a POST body (for example time entries) | Ignored; the server takes both from the Clerk session |
| SEC-04 | Horizontal access | As an employee, `GET /api/users/<other-id>`, `/api/attendance/calendar?userId=<other>` and `/api/team/timesheets/<other>/<week>` | 403, or only your own data |
| SEC-05 | Manager outside their team | As a manager, open a user who isn't a direct report | 403 |
| SEC-06 | Report filter bypass | As an employee, `/api/reports/time/details?users=<other-id>` | Other user silently dropped; only your own rows |
| SEC-07 | Role escalation | As an employee, `PATCH /api/users/me` with `{"role":"admin"}` | The role field is ignored or rejected |
| SEC-08 | Admin-only APIs | As a manager or employee, call `/api/settings/org` (GET and PATCH) and `POST /api/attendance/holidays` | 403 |
| SEC-09 | Agent token storage | Look at the `agent_devices` table | Only `access_token_hash` / `refresh_token_hash` (HMAC-SHA256) are stored, never plaintext tokens |
| SEC-10 | Screenshot access | Open a screenshot storage path directly, without a signed URL | Denied (the bucket is private) |
| SEC-11 | Service role key | Search the browser bundle and DevTools for `SUPABASE_SERVICE_ROLE_KEY` or `CLERK_SECRET_KEY` | Not found |
| SEC-12 | Webhook signature | POST to `/api/webhooks/clerk` without valid Svix headers | Rejected (400 or 401); no DB change |
| SEC-13 | Input validation | Send oversized or invalid fields to any mutation endpoint | 400 with a Zod error; no 500 |
| SEC-14 | XSS | Put `<script>alert(1)</script>` in a description, project name or note | Shown as text; the script never runs |
| SEC-15 | Deactivated user | Deactivate a signed-in user, then refresh their page | They're signed out or get 403; they can't sign in again |
| SEC-16 | Last-admin protection | Demote or deactivate the only admin | 403 |
| SEC-17 | Privacy of agent data | Look at stored activity samples | Domain only (no URL path or query); titles are filtered against the sensitive patterns |
| SEC-18 | Notification privacy | `PATCH /api/notifications/<another user's id>/read` | 403 or 404; that user's notification is unchanged |

---

## 8. Reporting results
- Fill in `test-cases.csv`:
  - **Status**: `Pass`, `Fail`, `Blocked` or `Not Run`
  - **Tester**, and **Date** as `YYYY-MM-DD`
  - **Notes**: what you actually saw
- For every failure, include:
  - The test case ID
  - The role you were signed in as
  - The URL or endpoint
  - Steps to reproduce
  - Expected and actual results
  - A screenshot or the response body

**Known spec conflict:** `timesheet.md` §9 allows submitting with 0 entries, but §6.3
and §8.3 and `team-timesheet-approvals.md` say submit is blocked. TS-15 tests the
blocking behaviour. Ask the product owner before filing a bug either way.
