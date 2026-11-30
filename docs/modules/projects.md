# Projects Module — FocusTracker

## 1. Overview
Projects are containers for time entries. Every time entry (except idle)
belongs to a project. Admin/Manager create projects, assign members,
and optionally set budgets.

**Module Owner:** Track → Projects
**Primary Users:** Admin (all), Manager (own), Employee (assigned only)

## 2. Roles & Permissions
| Action | Employee | Manager | Admin |
|---|---|---|---|
| View assigned projects | ✅ | ✅ | ✅ |
| View all projects | ❌ | ✅ | ✅ |
| Create project | ❌ | ✅ | ✅ |
| Edit own project | ❌ | ✅ | ✅ |
| Edit any project | ❌ | ❌ | ✅ |
| Archive project | ❌ | ✅ (own) | ✅ |
| Manage project members | ❌ | ✅ (own) | ✅ |
| Set budget | ❌ | ✅ (own) | ✅ |

## 3. Core Concepts
- **Project:** name, code (optional short code), description, color, status
  (active/archived/completed), billable default, budget_hours (optional).
- **Project Members:** users assigned to a project with role `member` or `lead`.
- **Archived Project:** cannot receive new time entries; existing entries remain.
- **Completed Project:** read-only; cannot receive new entries.

## 4. User Stories
1. Admin creates project "Mobile App" with code "MOB", assigns 3 employees.
2. Manager sees only projects they created OR are a member of.
3. Employee sees only projects they're assigned to (dropdown in TimeSheet).
4. Admin archives a project; new entries blocked, old entries intact.
5. Admin edits project color; timesheet grid updates color.
6. Project budget 100 hours: progress bar shows on project detail.

## 5. Database Tables
- `projects` (see schema)
- `project_members` (many-to-many)
- `time_entries` reference by `project_id`

## 6. API Endpoints

| Method | Endpoint | Purpose | Roles |
|---|---|---|---|
| GET | `/api/projects` | List projects (filtered by role) | All |
| GET | `/api/projects/:id` | Single project with members + stats | All (permission-checked) |
| POST | `/api/projects` | Create | Manager, Admin |
| PATCH | `/api/projects/:id` | Update | Manager (own), Admin |
| DELETE | `/api/projects/:id` | Archive (soft) | Manager (own), Admin |
| POST | `/api/projects/:id/members` | Add member | Manager (own), Admin |
| DELETE | `/api/projects/:id/members/:userId` | Remove member | Manager (own), Admin |

### POST /api/projects — Body (Zod)
```ts
{
  name: string (2-80),
  code?: string (2-8, uppercase, unique per org),
  description?: string (max 500),
  color: string (hex, default '#3b82f6'),
  isBillableDefault: boolean,
  budgetHours?: number (positive int),
  memberIds?: string[] (Clerk user IDs)
}


GET /api/projects — Response
{
  id, name, code, color, status, isBillableDefault, budgetHours,
  memberCount, totalHoursLogged, createdAt
}

GET /api/projects/:id — Response (extended)

{
  ...project fields,
  members: [{ userId, fullName, avatarUrl, roleInProject }],
  stats: {
    totalHoursLogged: number,
    budgetHours: number | null,
    budgetUsedPct: number | null,
    activeMembers: number,
    lastEntryAt: string | null
  }
}

7. UI Pages & Components

7. UI Pages & Components
Pages:

/track/projects — list (table or card grid)

/track/projects/:id — detail (stats, members, recent entries)

Components:

ProjectsTable — list with search, status filter, sort

ProjectFormDialog — create/edit (shadcn dialog + react-hook-form)

ProjectCard — card view (name, color dot, member avatars, hours)

ProjectMembersPanel — add/remove members, show roles

ProjectStatsCard — hours logged, budget progress bar

ProjectSelector — used in TimeSheet entry form (cascading select)

ProjectStatusBadge — active/archived/completed

8. Business Logic
Create
Zod validate. Manager/Admin only.

Code (if provided) must be unique per org (409 if exists).

Insert project; created_by = current user.

Bulk insert project_members for memberIds (+ creator as lead).

Manager automatically added as lead member.

Update
Manager can update projects where created_by = self OR lead member.

Admin can update any.

Archive
Set status = 'archived'.

New time entries blocked (validation in TimeSheet action).

Existing entries + reports remain.

Delete
Hard delete NOT allowed if any time entries exist. Force archive.

Else hard delete + cascade project_members.

Member Management
Adding a member sends in-app notification (type: project_member_added — future).

Removing a member doesn't affect their past entries.

Budget
budgetHours displayed as progress bar.

Warning at 80%, red at 100%. Notification to Manager (future).

9. Edge Cases
Case	Behavior
Project name duplicate	Allowed (only code unique)
Archived project in TimeSheet	Hidden from dropdown
Member removed while having draft entries	Past entries OK; new entries blocked for that project
Project with 0 members	Warning on detail page, no hard block
Budget 0 or negative	Rejected by Zod
Delete project with entries	400 "Archive instead"
Manager deletes own project	Soft-delete (archive) allowed

10. Validation (Zod)

export const projectSchema = z.object({
  name: z.string().min(2).max(80),
  code: z.string().min(2).max(8).regex(/^[A-Z0-9]+$/).optional(),
  description: z.string().max(500).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#3b82f6'),
  isBillableDefault: z.boolean().default(false),
  budgetHours: z.number().int().positive().optional(),
  memberIds: z.array(z.string()).optional(),
});

11. Deliverables Checklist
□ Drizzle schema: projects, project_members
□ Zod validations
□ Server Actions: create, update, archive, addMember, removeMember
□ API routes: GET list, GET single
□ ProjectsTable, ProjectFormDialog, ProjectCard
□ Project detail page with members + stats
□ ProjectSelector (reusable for TimeSheet)
□ Permission helpers: canViewProject, canEditProject
□ Seed: 2 projects with members

