# Reports → Computer Activities — FocusTracker

## 1. Overview
Visualizes data ingested by the Desktop Agent (separate deliverable).
Sub-reports: Activities Summary, Sites & Apps, Categories, Screenshots.

**Module Owner:** Reports → Computer Activities
**Primary Users:** All (scoped by role)
**Data Source:** `activity_samples`, `screenshots`, `activity_categories`, `category_rules`

## 2. Roles & Permissions
- Employee: own data only + can view own screenshots
- Manager: own + team
- Admin: all + manages categories/rules + can disable screenshots org-wide

## 3. Core Concepts

### Activity Sample
1-minute aggregated chunk recorded by Desktop Agent:
- Active app (process name)
- Active window title (sensitive-filtered)
- Active domain (browser — domain only, no path)
- Idle seconds
- Auto-assigned category (via category_rules)

### Category
Admin-defined. E.g., "Development", "Communication", "Social Media".
Each has `productivity_type`: productive / neutral / unproductive.

### Category Rule
Maps app/domain/keyword → category.
- `match_type`: app | domain | title_keyword
- `match_value`: 'Code.exe', 'github.com', 'jira'
- Priority: first match wins (by match_type priority: domain > app > keyword, then created_at asc)

### Screenshot
Captured periodically (10 min default). Stored in Supabase Storage.
Metadata in DB. Signed URL for viewing.

## 4. Sub-reports

### 4.1 Activities Summary
Time-range overview:
- Total tracked time (non-idle)
- Idle time
- Productive / Neutral / Unproductive breakdown (pie chart)
- Top 10 apps (bar chart)
- Top 10 domains
- Daily trend line (optional)

### 4.2 Sites & Apps
Table of every app and domain with time spent.
- Toggle: Apps | Sites | Both
- Columns: Name, Category, Time, % of total, Sample count
- Sort by time desc
- Filter: category

### 4.3 Categories
Breakdown by admin-defined categories.
- Cards per category with time + % + productivity type
- Drill-down: click category → shows apps/domains in that category

### 4.4 Screenshots
Grid/gallery view of screenshots.
- Filter: user, date range
- Group by: date
- Click → modal with full image
- "Download" per screenshot
- **Skip** button (mark as reviewed — v2)

## 5. Desktop Agent → Backend API Contract

### POST `/api/agent/sync` (Batch upload)

**Auth:** `Authorization: Bearer <access token>` only, issued by browser device login (modules/settings.md §3.3). Server computes `HMAC-SHA256(AGENT_API_KEY_SECRET, token)` → looks up a non-revoked, unexpired `agent_devices.access_token_hash`. Missing, invalid, expired or revoked → `401 { error: 'Unauthorized' }`.

**Body (Zod):**
```ts
{
  samples: Array<{
    sampleAt: string,          // ISO 8601, minute-aligned
    activeApp: string,         // 'Code.exe'
    activeWindowTitle: string, // filtered client-side
    activeDomain?: string,     // 'github.com' (no path)
    isIdle: boolean,
    idleSeconds: number,       // 0-60
  }>,
  screenshots?: Array<{
    capturedAt: string,
    base64: string,            // JPEG, max 500KB
    width: number,
    height: number,
  }>
}

Response: { accepted: number, rejected: number, config: AgentConfig }

AgentConfig:
{
  screenshotEnabled: boolean,
  screenshotIntervalMinutes: number,
  sensitivePatterns: string[],
  projectsAndKeywords: Array<{ projectId, name, keywords: string[] }>
}

GET /api/agent/config
Agent fetches config on startup + every 5 min.
Returns projects + keywords (for auto-time tracking) + screenshot settings.

Auth: same Bearer access token.
Device Login (Web UI)
The agent starts a login (`POST /api/agent/auth/start`) and opens `/desktop-login` in the browser.

The signed-in user checks the code and approves; the agent's poll then receives an access token (1 h) and a refresh token (30 d, rotated by `POST /api/agent/auth/refresh`).

Only HMAC hashes of the tokens are stored in `agent_devices`.

Settings → Desktop Agent → Connected Devices lists devices; Revoke sets `revoked_at`, after which the agent gets 401.

6. Database Queries
Summary query

SELECT
  ac.name AS category,
  ac.productivity_type,
  SUM(60 - s.idle_seconds) AS tracked_seconds
FROM activity_samples s
LEFT JOIN activity_categories ac ON s.category_id = ac.id
WHERE s.organization_id = $1
  AND s.user_id = ANY($2)
  AND s.sample_at >= $3 AND s.sample_at < $4
GROUP BY ac.name, ac.productivity_type;
Sites & Apps query
SELECT
  s.active_app AS app,
  s.active_domain AS domain,
  COUNT(*) AS samples,
  SUM(60 - s.idle_seconds) AS tracked_seconds
FROM activity_samples s
WHERE s.organization_id = $1
  AND s.user_id = ANY($2)
  AND s.sample_at >= $3 AND s.sample_at < $4
GROUP BY s.active_app, s.active_domain
ORDER BY tracked_seconds DESC;

Screenshots query
SELECT id, user_id, captured_at, storage_path, width, height, file_size_bytes
FROM screenshots
WHERE organization_id = $1
  AND user_id = ANY($2)
  AND captured_at >= $3 AND captured_at < $4
ORDER BY captured_at DESC
LIMIT 100;

Signed URL generation (server, per request):

const { data } = await supabase.storage
  .from('screenshots')
  .createSignedUrl(storagePath, 3600); // 1 hour
  7. API Endpoints
Method	Endpoint	Purpose
GET	/api/reports/activities/summary?from&to&users	Summary
GET	/api/reports/activities/sites-apps?from&to&users&category	Sites & Apps
GET	/api/reports/activities/categories?from&to&users	Categories
GET	/api/reports/activities/screenshots?from&to&users&page	Screenshots (paginated)
GET	/api/reports/activities/screenshots/:id/url	Signed URL
Agent		
POST	/api/agent/sync	Batch ingest
GET	/api/agent/config	Agent config
Category Assignment (on ingest)
async function assignCategory(orgId, app, domain, title) {
  const rules = await db.select().from(categoryRules)
    .where(eq(categoryRules.organizationId, orgId))
    .orderBy(asc(categoryRules.createdAt));
  for (const rule of rules) {
    if (rule.matchType === 'app' && rule.matchValue.toLowerCase() === app.toLowerCase()) return rule.categoryId;
    if (rule.matchType === 'domain' && domain && rule.matchValue.toLowerCase() === domain.toLowerCase()) return rule.categoryId;
    if (rule.matchType === 'title_keyword' && title.toLowerCase().includes(rule.matchValue.toLowerCase())) return rule.categoryId;
  }
  return null; // uncategorized
}
8. UI Pages & Components
Pages:

/reports/computer-activities — tabs: Summary / Sites & Apps / Categories / Screenshots

Components:

ComputerActivitiesPage — tabs wrapper

ActivitiesFiltersBar — date range + users (role-scoped) + category

ActivitiesSummaryView — cards + pie chart + top apps bar chart

ProductivityPieChart — Recharts

SitesAppsTable — sortable table

CategoriesView — card grid with drill-down

ScreenshotsGallery — date-grouped grid

ScreenshotModal — full image + metadata + download

ScreenshotThumbnail — lazy-loaded, blurred until loaded

ScreenshotDisabledBanner — "Screenshots disabled by admin" (if org setting off)

Settings sub-page (Admin):

/settings/org includes:

Screenshot toggle + interval + retention

Categories CRUD

Category rules CRUD

9. Business Logic
Ingest Flow
Agent POSTs batch (samples + screenshots).

Verify Bearer access token against agent_devices → get userId + orgId.

Zod validate batch (max 100 samples, max 20 screenshots per request).

For each sample:

Deduplicate by (user_id, sample_at) — upsert.

Assign category.

Insert.

For each screenshot:

Upload to Storage: {org}/{user}/{date}/{uuid}.jpg

Insert DB row.

Return accepted count + config.

Screenshot Privacy
Title filter: agent filters sensitive keywords client-side BEFORE send.

URL privacy: only domain sent, never full path or query.

Retention: cron job (v2) deletes screenshots older than retention_days.

Access: Employee sees own. Manager sees team. Admin sees all.

Idle Time
Sample with idle_seconds > 30 → marked idle.

Idle samples don't count as "tracked time".

Should still appear in raw sample log for transparency.

Category Auto-Assignment Priority
Domain rule (most specific)

App rule

Title keyword (least specific)

10. Edge Cases
Case	Behavior
Agent offline	Misses batches — no backfill unless agent queues
Duplicate sample_at	Upsert (last wins)
Screenshot > 500KB	Rejected, log error, sample still accepted
Missing / invalid / expired token	401 { error: 'Unauthorized' }
Revoked device	401 { error: 'Unauthorized' } (agent must log in again)
Screenshots disabled by admin	Agent config returns screenshotEnabled: false, agent stops capturing
Category rule changed	Only affects future samples; historical keeps old category
Deleted category	Orphaned samples category_id = null → "Uncategorized"
Very large date range	Paginate + limit
Signed URL expired	Client re-fetches via /screenshots/:id/url
11. Validation (Zod)

export const agentSyncSchema = z.object({
  samples: z.array(z.object({
    sampleAt: z.string().datetime(),
    activeApp: z.string().min(1).max(200),
    activeWindowTitle: z.string().max(500),
    activeDomain: z.string().max(200).optional(),
    isIdle: z.boolean(),
    idleSeconds: z.number().int().min(0).max(60),
  })).max(100),
  screenshots: z.array(z.object({
    capturedAt: z.string().datetime(),
    base64: z.string().max(700_000),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  })).max(20).optional(),
});

export const categorySchema = z.object({
  name: z.string().min(2).max(50),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  productivityType: z.enum(['productive', 'neutral', 'unproductive']),
});

export const categoryRuleSchema = z.object({
  categoryId: z.string().uuid(),
  matchType: z.enum(['app', 'domain', 'title_keyword']),
  matchValue: z.string().min(1).max(200),
});

12. Deliverables Checklist
□ Agent API: sync, config (with key auth middleware)
□ Category auto-assign helper
□ Storage bucket setup: screenshots (private)
□ Storage upload helper
□ Reports APIs: summary, sites-apps, categories, screenshots
□ Signed URL endpoint
□ All 4 UI tabs
□ Category CRUD UI (in settings)
□ Category rules CRUD UI
□ Device login + Connected Devices UI (in settings)
□ Seed: activity samples + categories + rules (for testing without agent)
□ Out of scope: actual Desktop Agent (separate docs)

