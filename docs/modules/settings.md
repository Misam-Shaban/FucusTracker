# Settings — FocusTracker

## 1. Overview
Two settings areas:
- **Org Settings** (Admin only) — office hours, screenshots, categories,
  desktop agent config
- **User Settings** (All) — profile, timezone, desktop agent API key

**Module Owner:** Settings
**Routes:** `/settings/org`, `/settings/profile`, `/settings/desktop-agent`

## 2. Roles & Permissions
| Action | Employee | Manager | Admin |
|---|---|---|---|
| View/edit own profile | ✅ | ✅ | ✅ |
| View org settings | ❌ | ❌ | ✅ |
| Edit org settings | ❌ | ❌ | ✅ |
| Manage categories | ❌ | ❌ | ✅ |
| Manage agent API keys (own) | ✅ | ✅ | ✅ |
| Manage holidays | ❌ | ❌ | ✅ |

## 3. Sub-pages

### 3.1 Org Settings (`/settings/org`) — Admin
Tabs:
- **General:** Company name (read-only from Clerk), timezone, week start day
- **Attendance:** Office hours (start/end), grace period, lunch window, default working days
- **TimeSheet:** Default weekly capacity, billable default per new project
- **Screenshots:** Enabled toggle, interval minutes (5–30), retention days (7–90)
- **Categories:** List + CRUD + rules
- **Holidays:** List + CRUD (or link to attendance page)
- **Agent:** Sensitive patterns for title filtering, agent config refresh

### 3.2 Profile (`/settings/profile`) — All users
Sections:
- Basic: full name, email (read-only), avatar upload, phone
- Preferences: timezone dropdown, weekly capacity (display only for employee)
- Account: sign out, delete request (contact admin)

### 3.3 Desktop Agent (`/settings/desktop-agent`) — All users
- Explanation card: "Install FocusTracker Desktop Agent"
- "Connected Devices" card: device name, system, connected and last used dates, and a
  Revoke button. Admins see every device in the org.
- "Legacy API Keys (for scripts/kiosk only)", collapsed:
  - "Generate New Key" button → shows plaintext once in modal (copy)
  - List of keys (prefix, device name, created, last used) + revoke button
  - Warning: "Never share your API key"
- "Download Windows Agent" button → `FocusTrackerAgent.zip`, with
  version / size / date below it ("Not yet available" until a release is uploaded)

**Agent download.** The ZIP contains `FocusTrackerAgent.exe`, `config.json`,
`Install.bat`, `Uninstall.bat` and `README.txt`.
- The ZIP is the same for everyone and holds no credentials. `config.json` has only
  `api_url`, `screenshot_enabled` and `screenshot_interval_minutes`.
- The exe must support device login. Builds that require `api_key` in `config.json`
  refuse to start with this ZIP.
- The text files are inlined in `lib/agent/templates.ts`. Keep them identical to
  `distribution/agent/*.template` (a unit test checks this).

**Device login.** Replaces API keys for the Desktop Agent.
1. The agent calls `POST /api/agent/auth/start` and opens `verificationUrl` in the browser.
2. The user signs in if needed, checks the code and clicks "Approve & Connect" on `/desktop-login`.
3. The agent, polling `GET /api/agent/auth/poll?deviceCode=…`, receives its tokens once.
4. It sends `Authorization: Bearer <accessToken>` (valid 1 hour). On 401 it calls
   `POST /api/agent/auth/refresh`, which replaces both tokens. If that also returns 401
   (revoked, or unused for 30 days), the user has to log in again.

Poll responses: 200 `pending`; 200 `approved` with tokens; 410 `expired`; 410 `consumed`
(tokens already handed out); 404 unknown code.

**Publishing a release (manual, Supabase dashboard → Storage):**
1. Create a **private** bucket named `agent-releases`. Its file size limit must
   be larger than the exe.
2. Upload the Windows build as `FocusTrackerAgent.exe` at the bucket root.
3. Upload `metadata.json` next to it (`size` is in bytes):
   `{ "version": "1.0.0", "size": 20000000, "uploadedAt": "2026-12-15T00:00:00Z" }`

For a new version, replace both files. The server reads them with
`SUPABASE_SERVICE_ROLE_KEY`, so the bucket needs no access policies.

## 4. Database
Uses `organizations` (settings) + `agent_api_keys` + `agent_auth_requests` + `agent_devices` + `activity_categories` + `category_rules` + `holidays`.

## 5. API Endpoints

| Method | Endpoint | Purpose | Roles |
|---|---|---|---|
| GET | `/api/settings/org` | Read org settings | Admin |
| PATCH | `/api/settings/org` | Update org settings | Admin |
| GET | `/api/settings/categories` | List categories + rules | Admin |
| POST | `/api/settings/categories` | Create category | Admin |
| PATCH | `/api/settings/categories/:id` | Update | Admin |
| DELETE | `/api/settings/categories/:id` | Delete (block if `is_default`) | Admin |
| POST | `/api/settings/category-rules` | Create rule | Admin |
| DELETE | `/api/settings/category-rules/:id` | Delete rule | Admin |
| GET | `/api/agent/keys` | List own keys | All |
| POST | `/api/agent/keys` | Generate key | All |
| DELETE | `/api/agent/keys/:id` | Revoke | All |
| GET | `/api/agent/download` | Agent ZIP (no credentials) | All |
| POST | `/api/agent/auth/start` | Begin a device login | Public |
| GET | `/api/agent/auth/poll` | Login status, then tokens once | Public (device code) |
| POST | `/api/agent/auth/refresh` | Rotate the token pair | Public (refresh token) |
| POST | `/api/agent/auth/approve` | Approve a user code | All |
| GET | `/api/agent/devices` | Own devices (admin: whole org) | All |
| DELETE | `/api/agent/devices/:id` | Revoke a device | Owner, Admin |
| GET | `/api/agent/release-info` | `{ data: { version, size, uploadedAt } }`, or `{ data: null }` if unpublished | All |

### PATCH /api/settings/org — Body (Zod)
```ts
{
  timezone?: string,
  weekStartDay?: number (1=Mon..0=Sun),
  officeStartTime?: string (HH:MM),
  officeEndTime?: string,
  gracePeriodMinutes?: number (0-60),
  lunchStartTime?: string,
  lunchEndTime?: string,
  defaultWeeklyCapacityHours?: number (1-80),
  screenshotEnabled?: boolean,
  screenshotIntervalMinutes?: number (5-30),
  screenshotRetentionDays?: number (7-90),
  sensitivePatterns?: string[] (max 50),
}
Each field optional — patch semantics.

POST /api/agent/keys
Generate 32-byte random key → base64url → sk_live_<random>

Hash with SHA-256 → store key_hash, key_prefix

Return plaintext key once — never retrievable again

Body: { deviceName?: string }

6. UI Components
Org Settings:

OrgSettingsTabs — tabs wrapper

GeneralSettingsForm

AttendanceSettingsForm — office hours, grace, lunch

ScreenshotSettingsForm — toggle, interval slider, retention

CategoriesManager — list with edit/delete, "Add Category" button

CategoryRulesManager — per-category rules list + add rule dialog

SensitivePatternsEditor — tag input

HolidaysManager — list + add/delete

Profile:

ProfileSettingsForm — basic fields

TimezoneSelector

AvatarUploader — uses Supabase Storage (bucket avatars)

Desktop Agent:

ConnectedDevices — table with revoke buttons

AgentKeyList — legacy keys table with revoke buttons

GenerateKeyDialog — shows plaintext once + copy button

AgentInstallInstructions — download button, release info, install steps

7. Business Logic
Settings Update
Admin only. Zod validate.

organizations row upsert (one per Clerk org).

Some settings affect other modules immediately:

Office hours → attendance statuses recalc on next view

Timezone → default for new users

Audit log.

Category Management
Cannot delete if is_default = true.

Deleting category → orphan rules (category_id null, cleaned up by cascade).
Use ON DELETE CASCADE on rules.

v1: allow, samples become uncategorized (set category_id = null).

Agent Key Generation
Max 5 active keys per user.

Plaintext shown once in modal.

key_prefix used for display ("sk_live_abc1...").

Avatar Upload
Max 2MB, JPG/PNG/WebP.

Resize to 256x256 client-side before upload (optional).

Storage path: {org_id}/{user_id}/avatar.jpg.

Save public URL in users.avatar_url.

Sensitive Patterns
Used by Desktop Agent to filter window titles (e.g., "password", "bank", "login").

Sent to agent via /api/agent/config.

Store as text[] column on organizations.

8. Edge Cases
Case	Behavior
Update org settings with invalid time	400
Week start change	Only affects new week computation — existing timesheets unchanged
Delete default category	403
Revoke last key	Allowed (user can regenerate)
Generate 6th key	400 "Max 5 keys"
Agent tries old revoked key	401
Avatar > 2MB	400
Non-admin opens /settings/org	Redirect /403
Timezone change	New entries use new TZ
Sensitive pattern with >50 items	400
9. Validation (Zod)
export const orgSettingsSchema = z.object({
  timezone: z.string().optional(),
  weekStartDay: z.number().int().min(0).max(6).optional(),
  officeStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  officeEndTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  gracePeriodMinutes: z.number().int().min(0).max(60).optional(),
  lunchStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  lunchEndTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  defaultWeeklyCapacityHours: z.number().int().min(1).max(80).optional(),
  screenshotEnabled: z.boolean().optional(),
  screenshotIntervalMinutes: z.number().int().min(5).max(30).optional(),
  screenshotRetentionDays: z.number().int().min(7).max(90).optional(),
  sensitivePatterns: z.array(z.string().min(1).max(100)).max(50).optional(),
}).refine(d => {
  if (d.officeStartTime && d.officeEndTime) return d.officeStartTime < d.officeEndTime;
  return true;
}, { message: 'Office end must be after start' });
10. Deliverables Checklist
□ API: org settings get/patch, categories CRUD, rules CRUD, agent keys CRUD
□ Avatar upload to Supabase Storage
□ OrgSettingsTabs + all forms
□ CategoriesManager + rules UI
□ SensitivePatternsEditor
□ HolidaysManager (or link to attendance)
□ ProfileSettingsForm
□ AgentKeyList + GenerateKeyDialog
□ Permission gate (admin) on /settings/org
□ Seed: default categories (Development, Communication, Browsing, Design) + basic rules

