# Reports → Time — FocusTracker

## 1. Overview
Time reports visualize time_entries data. Three sub-reports: Summary
(aggregated), Details (row-per-entry), By Day (daily totals).

**Module Owner:** Reports → Time
**Primary Users:** All (scoped by role)
**Data Source:** `time_entries` + `timesheets` + `projects` + `users`

## 2. Roles & Permissions
- Employee: own data only
- Manager: own + direct reports
- Admin: all org data

Filters are role-scoped server-side — user cannot bypass by changing query params.

## 3. Sub-reports

### 3.1 Summary
Aggregate hours by dimension (user / project / task / day).
- Columns: Total hours, Billable hours, Non-billable hours, Idle hours
- Group by: Project | User | Day (toggle)
- Chart: Bar or pie (Recharts)

### 3.2 Details
Row-per-entry table.
- Columns: Date, User, Project, Description, Start, End, Duration, Billable
- Sortable, paginated (50/page), searchable by description
- Export CSV

### 3.3 By Day
Daily calendar-style view.
- Rows: dates in range
- Columns: Total hours, Billable, Idle, entries count
- Drill into a day → filter to Details view for that day

## 4. Common Filters (all sub-reports)
- **Date range:** presets (Today, This Week, Last Week, This Month, Last Month, Custom)
- **Projects:** multi-select (default: all visible to user)
- **Users:** multi-select (role-scoped — Employee sees only self)
- **Billable:** all / billable / non-billable
- **Include idle time:** toggle (default off)
- **Group by:** project/user/day (Summary only)

Filters stored in URL params (shareable link) + Zustand store.

## 5. Database Queries

All queries use `time_entries` with joins. Server-side aggregation via SQL.

### Summary query (group by project)
```sql
SELECT
  p.id, p.name, p.color,
  SUM(te.duration_seconds) AS total_seconds,
  SUM(CASE WHEN te.is_billable THEN te.duration_seconds ELSE 0 END) AS billable_seconds,
  SUM(CASE WHEN te.is_idle THEN te.duration_seconds ELSE 0 END) AS idle_seconds
FROM time_entries te
LEFT JOIN projects p ON te.project_id = p.id
WHERE te.organization_id = $1
  AND te.entry_date BETWEEN $2 AND $3
  AND te.user_id = ANY($4)   -- role-scoped user list
  AND te.project_id = ANY($5) -- if filter applied
  AND te.is_idle = false     -- unless include_idle
GROUP BY p.id, p.name, p.color
ORDER BY total_seconds DESC;

Details query

SELECT
  te.id, te.entry_date, te.start_time, te.end_time, te.duration_seconds,
  te.description, te.is_billable, te.is_idle, te.source,
  u.id AS user_id, u.full_name, u.avatar_url,
  p.id AS project_id, p.name AS project_name, p.color AS project_color
FROM time_entries te
JOIN users u ON te.user_id = u.id
LEFT JOIN projects p ON te.project_id = p.id
WHERE te.organization_id = $1
  AND te.entry_date BETWEEN $2 AND $3
  AND te.user_id = ANY($4)
  AND te.project_id = ANY($5)
  AND ($6::boolean IS NULL OR te.is_billable = $6)
  AND ($7::boolean OR te.is_idle = false)
ORDER BY te.entry_date DESC, te.start_time DESC
LIMIT 50 OFFSET $8;

By Day query

SELECT
  te.entry_date,
  SUM(te.duration_seconds) AS total_seconds,
  SUM(CASE WHEN te.is_billable THEN te.duration_seconds ELSE 0 END) AS billable_seconds,
  SUM(CASE WHEN te.is_idle THEN te.duration_seconds ELSE 0 END) AS idle_seconds,
  COUNT(*) AS entry_count
FROM time_entries te
WHERE te.organization_id = $1
  AND te.entry_date BETWEEN $2 AND $3
  AND te.user_id = ANY($4)
GROUP BY te.entry_date
ORDER BY te.entry_date;

6. API Endpoints
Method	Endpoint	Purpose
GET	/api/reports/time/summary?from&to&groupBy&projects&users&billable&includeIdle	Summary
GET	/api/reports/time/details?from&to&projects&users&billable&includeIdle&search&page	Details (paginated)
GET	/api/reports/time/by-day?from&to&projects&users&includeIdle	By Day
GET	/api/reports/time/export?from&to&...&format=csv	CSV export
Server-side role enforcement:

const user = await getCurrentUser();
let allowedUserIds: string[];
if (user.role === 'employee') allowedUserIds = [user.id];
else if (user.role === 'manager') {
  const reports = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.organizationId, user.organizationId), eq(users.managerId, user.id)));
  allowedUserIds = [user.id, ...reports.map(r => r.id)];
} else {
  const all = await db.select({ id: users.id }).from(users)
    .where(eq(users.organizationId, user.organizationId));
  allowedUserIds = all.map(u => u.id);
}

Requested users filter is intersected with allowedUserIds. If client
passes a user not in allowed list → silently drop.

Pagination: Details = offset (50/page). Summary/ByDay = no pagination.

Export limit: CSV max 10,000 rows. Larger → 400 with message "Narrow your range".

7. UI Pages & Components
Pages:

/reports/time — main page with tabs (Summary / Details / By Day)

Components:

TimeReportsPage — tabs wrapper

ReportFiltersBar — sticky top filter bar (date range, projects, users, billable, idle)

DateRangePicker — preset + custom

MultiSelectProjects, MultiSelectUsers — role-scoped

SummaryView — table + chart (Recharts BarChart or PieChart)

SummaryGroupToggle — project/user/day

DetailsView — paginated table, sortable columns, description search

ByDayView — table with day rows + drill-down

ExportButton — CSV download

ReportEmptyState — "No data for selected range"

8. Business Logic
Date Range Default
Default: This Week (current week based on user's timezone).

Server validates from <= to, to - from <= 1 year. Else 400.

Timezone
User's timezone passed in header X-User-Timezone.

All entry_date filters are date-only (no TZ conversion needed).

Timestamps displayed in user TZ.

Chart Data
Summary by project: pie chart with total_seconds per project.

Summary by day (if groupBy=day): bar chart, x=date, y=hours.

CSV Export Format

Date,User,Project,Description,Start,End,Duration (h),Billable,Idle,Source
2026-11-30,Ayesha Khan,Mobile App,API integration,09:15,11:45,2.5,Yes,No,timer
Duration formatted as decimal hours (2.5 = 2h 30m).

Empty States
No filters matched → "No entries found in this range. Try widening the range."

9. Edge Cases
Case	Behavior
from > to	400 "Invalid date range"
Range > 1 year	400
Client passes user not in allowed list	Silently dropped
Idle entries	Excluded unless includeIdle=true
Deleted/archived projects	Time entries still shown (historical join)
Entry with null project (idle)	Shown as "No project" or hidden
Cross-midnight entry	Counted on its entry_date only
Timezone change mid-range	Uses current TZ
More than 10k rows in CSV	400 "Narrow range or use filters"
10. Validation

export const reportFiltersSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  projects: z.array(z.string().uuid()).optional(),
  users: z.array(z.string()).optional(),
  billable: z.enum(['all', 'billable', 'non_billable']).default('all'),
  includeIdle: z.coerce.boolean().default(false),
}).refine(d => d.from <= d.to, { message: 'from must be <= to' })
  .refine(d => {
    const days = (new Date(d.to).getTime() - new Date(d.from).getTime()) / 86400000;
    return days <= 366;
  }, { message: 'Range too large' });
  11. Deliverables Checklist
□ API routes: summary, details, by-day, export
□ Role-scoping helper (getAllowedUserIds)
□ Zod filters schema
□ SummaryView + chart
□ DetailsView + table + pagination
□ ByDayView
□ ReportFiltersBar (all inputs)
□ URL param sync (shareable links)
□ CSV export
□ Empty states + loading skeletons

