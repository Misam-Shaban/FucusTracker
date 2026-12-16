# Database Schema (Drizzle + Supabase)

## Conventions

- All tables have `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- All tables have `organization_id TEXT NOT NULL` (Clerk org ID)
- All tables have `created_at TIMESTAMPTZ DEFAULT now()`
- Most tables have `updated_at TIMESTAMPTZ DEFAULT now()`
- RLS enabled on every table with policy `organization_id = (auth.jwt() -> 'o' ->> 'id')`
  (Clerk native integration claim). RLS is a safety net for direct Supabase client
  access only — Drizzle bypasses it, so queries must filter by `organization_id`.
- User references use `user_id TEXT` (Clerk user ID)
- Soft delete via `deleted_at TIMESTAMPTZ NULL` where relevant

## Tables

### 1. organizations
Not strictly needed (Clerk manages orgs), but useful for org-level settings cache.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | Clerk org ID (`org_xxx`) |
| name | TEXT | Display name |
| slug | TEXT UNIQUE | URL slug |
| timezone | TEXT | Default 'Asia/Karachi' |
| week_start_day | SMALLINT | 1 = Monday (default) |
| office_start_time | TIME | e.g., '09:00' |
| office_end_time | TIME | e.g., '18:00' |
| grace_period_minutes | SMALLINT | default 15 |
| lunch_start_time | TIME | default '13:00' |
| lunch_end_time | TIME | default '14:00' |
| screenshot_enabled | BOOLEAN | default true |
| screenshot_interval_minutes | SMALLINT | default 10 |
| screenshot_retention_days | SMALLINT | default 30 |
| default_weekly_capacity_hours | SMALLINT | default 40 |
| sensitive_patterns | TEXT[] | default '{}' |
| created_at, updated_at | TIMESTAMPTZ | |

### 2. users
Mirror of Clerk user — only fields we need.

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | Clerk user ID (`user_xxx`) |
| organization_id | TEXT NOT NULL | FK → organizations |
| email | TEXT NOT NULL | |
| full_name | TEXT | |
| avatar_url | TEXT | |
| role | TEXT NOT NULL | 'admin' \| 'manager' \| 'employee' |
| manager_id | TEXT NULL | FK → users.id (self-ref) |
| department | TEXT NULL | |
| designation | TEXT NULL | |
| employee_id | TEXT NULL | company-assigned, optional |
| phone | TEXT NULL | |
| timezone | TEXT | default org timezone |
| weekly_capacity_hours | SMALLINT | default 40 |
| working_days | SMALLINT[] | default {1,2,3,4,5} (Mon-Fri) |
| is_active | BOOLEAN | default true |
| joined_at | TIMESTAMPTZ | |
| last_active_at | TIMESTAMPTZ NULL | |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `(organization_id, role)`, `(organization_id, manager_id)`, `(organization_id, is_active)`

### 3. projects

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT NOT NULL | |
| name | TEXT NOT NULL | |
| code | TEXT NULL | short code, unique per org |
| description | TEXT NULL | |
| color | TEXT | hex, default '#3b82f6' |
| status | TEXT | 'active' \| 'archived' \| 'completed' |
| is_billable_default | BOOLEAN | default false |
| budget_hours | INTEGER NULL | optional |
| created_by | TEXT | Clerk user ID |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `(organization_id, status)`, unique `(organization_id, code)`

### 4. project_members
Many-to-many: users ↔ projects

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| project_id | UUID FK → projects | ON DELETE CASCADE |
| user_id | TEXT FK → users | |
| role_in_project | TEXT | 'member' \| 'lead' |
| added_at | TIMESTAMPTZ | |

Unique: `(project_id, user_id)`

### 5. tasks (SCHEMA ONLY — no UI in v1)

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| project_id | UUID FK → projects | |
| name | TEXT | |
| description | TEXT NULL | |
| status | TEXT | 'todo' \| 'in_progress' \| 'done' |
| created_at, updated_at | TIMESTAMPTZ | |

**Note:** No API, no UI, no seeds for tasks in v1. Only schema exists so
`time_entries.task_id` has a valid FK target when we add Tasks later.

### 6. timesheets (weekly container)

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| user_id | TEXT FK → users | |
| week_start_date | DATE | Monday (user-local) |
| status | TEXT | 'draft' \| 'submitted' \| 'approved' \| 'rejected' |
| total_seconds | INTEGER | denormalized |
| submitted_at | TIMESTAMPTZ NULL | |
| approved_by | TEXT NULL | |
| approved_at | TIMESTAMPTZ NULL | |
| rejection_reason | TEXT NULL | |
| created_at, updated_at | TIMESTAMPTZ | |

Unique: `(user_id, week_start_date)`
Indexes: `(organization_id, week_start_date, status)`

### 7. time_entries

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| user_id | TEXT FK → users | |
| project_id | UUID FK → projects NULL | null for idle entries |
| task_id | UUID FK → tasks NULL | reserved for future |
| entry_date | DATE | user-local date |
| start_time | TIMESTAMPTZ NULL | |
| end_time | TIMESTAMPTZ NULL | |
| duration_seconds | INTEGER NOT NULL | |
| description | TEXT | max 500, default '' |
| is_billable | BOOLEAN | default false |
| is_idle | BOOLEAN | default false |
| source | TEXT | 'manual' \| 'timer' \| 'desktop_agent' |
| week_start_date | DATE | computed, Monday |
| created_at, updated_at | TIMESTAMPTZ | |

Indexes: `(user_id, week_start_date)`, `(organization_id, week_start_date)`, `(user_id, entry_date)`
Constraint (app-level): no overlapping entries per user per day.

### 8. activity_categories
Admin-defined categories for apps/sites (e.g., "Development", "Social Media")

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| name | TEXT NOT NULL | |
| color | TEXT | hex |
| productivity_type | TEXT | 'productive' \| 'neutral' \| 'unproductive' |
| is_default | BOOLEAN | system-seeded (cannot delete) |
| created_at | TIMESTAMPTZ | |

Unique: `(organization_id, name)`

### 9. category_rules
Maps app/domain → category

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| category_id | UUID FK → activity_categories | |
| match_type | TEXT | 'app' \| 'domain' \| 'title_keyword' |
| match_value | TEXT | e.g., 'Code.exe', 'github.com', 'jira' |
| created_at | TIMESTAMPTZ | |

Indexes: `(organization_id, match_type)`

### 10. activity_samples
Desktop Agent → backend: aggregated 1-min chunks

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| user_id | TEXT FK → users | |
| sample_at | TIMESTAMPTZ | chunk start (1-min granularity) |
| active_window_title | TEXT | filtered |
| active_app | TEXT | process name, e.g., 'Code.exe' |
| active_domain | TEXT NULL | if browser, only domain |
| active_url_path | TEXT NULL | optional (config) |
| is_idle | BOOLEAN | |
| idle_seconds | INTEGER | 0–60 |
| category_id | UUID NULL | auto-assigned on ingest |
| created_at | TIMESTAMPTZ | |

Indexes: `(user_id, sample_at)`, `(organization_id, sample_at)`
**Retention:** 90 days (config via cron cleanup — v1 just leave, cleanup job in v2)

### 11. screenshots

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| user_id | TEXT | |
| captured_at | TIMESTAMPTZ | |
| storage_path | TEXT | Supabase Storage path |
| width | INTEGER | |
| height | INTEGER | |
| file_size_bytes | INTEGER | |
| activity_sample_id | UUID NULL | FK → activity_samples |
| created_at | TIMESTAMPTZ | |

**Storage:** Supabase Storage bucket `screenshots`, path:
`{organization_id}/{user_id}/{YYYY-MM-DD}/{uuid}.jpg`
**Access:** Signed URLs (short-lived, 1h). Admin/Manager/self only.

### 12. attendance_records
One row per user per day (clock in/out)

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| user_id | TEXT | |
| record_date | DATE | user-local |
| clock_in_at | TIMESTAMPTZ NULL | |
| clock_out_at | TIMESTAMPTZ NULL | |
| status | TEXT | 'present' \| 'late' \| 'absent' \| 'half_day' \| 'holiday' \| 'weekend' |
| late_minutes | INTEGER | default 0 |
| early_minutes | INTEGER | default 0 |
| total_worked_seconds | INTEGER | clock_out - clock_in - lunch |
| notes | TEXT NULL | |
| corrected_by | TEXT NULL | manager/admin who fixed |
| created_at, updated_at | TIMESTAMPTZ | |

Unique: `(user_id, record_date)`
Indexes: `(organization_id, record_date, status)`

### 13. away_entries (manual away time; auto-idle lives in time_entries)

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| user_id | TEXT | |
| entry_date | DATE | |
| start_time | TIMESTAMPTZ | |
| end_time | TIMESTAMPTZ | |
| duration_seconds | INTEGER | |
| reason | TEXT | 'break' \| 'meeting' \| 'personal' \| 'other' |
| notes | TEXT NULL | |
| created_at | TIMESTAMPTZ | |

Indexes: `(user_id, entry_date)`

### 14. holidays
Admin-defined holidays

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| name | TEXT | |
| date | DATE | |
| is_recurring_yearly | BOOLEAN | default false |
| created_at | TIMESTAMPTZ | |

Unique: `(organization_id, date)`

### 15. notifications

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| recipient_id | TEXT FK → users | |
| actor_id | TEXT NULL | who triggered |
| type | TEXT | 'timesheet_submitted' \| 'timesheet_approved' \| 'timesheet_rejected' \| 'timesheet_unlocked' \| 'user_invited' \| 'user_joined' \| 'attendance_corrected' \| 'project_member_added' \| 'agent_key_generated' |
| title | TEXT | |
| body | TEXT NULL | |
| link | TEXT NULL | e.g., '/team/timesheet-approvals?week=...' |
| metadata | JSONB NULL | e.g., { timesheetId, weekStart } |
| is_read | BOOLEAN | default false |
| read_at | TIMESTAMPTZ NULL | |
| created_at | TIMESTAMPTZ | |

Indexes: `(recipient_id, is_read, created_at DESC)`

### 16. agent_api_keys
Desktop agent authentication

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| user_id | TEXT | |
| key_hash | TEXT | SHA-256 of raw key |
| key_prefix | TEXT | first 8 chars, for display |
| device_name | TEXT NULL | |
| last_used_at | TIMESTAMPTZ NULL | |
| revoked_at | TIMESTAMPTZ NULL | |
| created_at | TIMESTAMPTZ | |

Indexes: `(user_id)`, `(key_hash)` unique

### 16a. agent_auth_requests
Browser-based device login: one row per attempt. Rows are deleted a day after they expire.

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT NULL | set on approval |
| user_id | TEXT NULL | set on approval |
| device_code | TEXT | 64-char hex secret held by the agent |
| user_code | TEXT | shown to the user, e.g. `BCDF-1234` |
| status | TEXT | 'pending' \| 'approved' \| 'consumed' \| 'expired' |
| device_name, os_info | TEXT NULL | |
| expires_at | TIMESTAMPTZ | 10 minutes after creation |
| created_at | TIMESTAMPTZ | |

Indexes: `(device_code)` unique, `(user_code)` unique, `(expires_at)`

### 16b. agent_devices
Connected devices and their current token pair

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| user_id | TEXT | |
| device_name | TEXT | |
| os_info | TEXT NULL | |
| access_token_hash, refresh_token_hash | TEXT | HMAC-SHA256 with `AGENT_API_KEY_SECRET` |
| access_expires_at | TIMESTAMPTZ | 1 hour |
| refresh_expires_at | TIMESTAMPTZ | 30 days, renewed on every refresh |
| last_used_at | TIMESTAMPTZ NULL | |
| revoked_at | TIMESTAMPTZ NULL | |
| created_at | TIMESTAMPTZ | |

Indexes: `(organization_id, user_id)`, `(access_token_hash)` unique, `(refresh_token_hash)` unique

### 17. audit_logs (minimal — for unlock/role changes)

| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| organization_id | TEXT | |
| actor_id | TEXT | |
| action | TEXT | 'timesheet.unlock', 'user.role_change', 'entry.delete_by_manager', etc. |
| target_type | TEXT | 'timesheet' \| 'user' \| 'time_entry' \| 'attendance_record' |
| target_id | TEXT | |
| metadata | JSONB NULL | |
| created_at | TIMESTAMPTZ | |

Indexes: `(organization_id, created_at DESC)`

## RLS Policies (applied to every table)

Applied by `drizzle/migrations/0001_rls.sql` (one policy per table, `authenticated` only;
`anon` has no policy and therefore no access):

```sql
ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_isolation" ON <table>
  AS PERMISSIVE FOR ALL TO authenticated
  USING (organization_id = ((select auth.jwt()) -> 'o' ->> 'id'))
  WITH CHECK (organization_id = ((select auth.jwt()) -> 'o' ->> 'id'));

-- organizations (PK is the Clerk org ID, no organization_id column):
--   USING / WITH CHECK (id = ((select auth.jwt()) -> 'o' ->> 'id'))
```

Additional per-table rules (e.g., users can only see own attendance unless manager) —
enforce in application layer (Server Actions / Route Handlers), not RLS.
RLS is only for org isolation and is a **safety net for direct Supabase client access
only**: Drizzle connects as `postgres` and bypasses RLS. Fine-grained roles →
`lib/permissions.ts`.

### Implementation notes (Phase 1)
- `activity_samples (user_id, sample_at)` is a **UNIQUE** index (agent ingest upserts on it).
- Extra indexes: `project_members (user_id)`, `tasks (project_id)`,
  `screenshots (user_id, captured_at)` and `(organization_id, captured_at)`.
- Every `organization_id` is an FK → `organizations.id` (ON DELETE CASCADE); every
  `user_id` / `recipient_id` is an FK → `users.id` (users are soft-deleted, never removed).
- Text enums (role, status, source, type, …) have CHECK constraints.
- `activity_samples.category_id` → ON DELETE SET NULL (deleted category = uncategorized).
- Shared column builders live in `lib/db/schema/columns.ts`.
- Migrations: `pnpm db:generate` + `pnpm db:migrate` (tracked journal). Avoid
  `db:push` on a migrated database — it bypasses the journal.

Drizzle Schema Location
lib/db/schema/*.ts — one file per domain:

users.ts (users + organizations)

projects.ts (projects + project_members + tasks)

time.ts (timesheets + time_entries)

activities.ts (activity_categories + category_rules + activity_samples + screenshots)

attendance.ts (attendance_records + away_entries + holidays)

notifications.ts (notifications + audit_logs)

agent.ts (agent_api_keys, agent_auth_requests, agent_devices)

Index file lib/db/schema/index.ts re-exports all.
lib/db/index.ts — drizzle client setup with Supabase connection string.

