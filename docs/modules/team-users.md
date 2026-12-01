# Team → Users — FocusTracker

## 1. Overview
User management: invite, list, profile, roles, manager hierarchy,
deactivation.

**Module Owner:** Team → Users
**Primary Users:** Admin (full), Manager (team view), Employee (self only)

## 2. Roles & Permissions
| Action | Employee | Manager | Admin |
|---|---|---|---|
| View own profile | ✅ | ✅ | ✅ |
| Edit own basic profile | ✅ | ✅ | ✅ |
| View team profiles | ❌ | ✅ | ✅ |
| View all users | ❌ | ❌ | ✅ |
| Invite users | ❌ | ✅ (employee only) | ✅ (any role) |
| Change role | ❌ | ❌ | ✅ |
| Change manager | ❌ | ❌ | ✅ |
| Change department/designation | ❌ | ❌ | ✅ |
| Deactivate user | ❌ | ❌ | ✅ |
| Change own weekly capacity | ❌ | ❌ | ✅ |

## 3. Core Concepts
- **User:** mirrors Clerk user. Role: admin/manager/employee.
- **Manager:** any user whose role is manager. Employee's `manager_id` points to them.
- **Reporting structure:** single manager per employee (flat hierarchy).
- **Deactivation:** soft (is_active=false) — Clerk user banned, data retained.
- **Invitation:** Clerk Organizations invitation → user accepts → auto-joins org.

## 4. User Stories
1. Admin invites new employee "ali@company.com" with role employee + manager "sara".
2. Ali accepts invite via email → Clerk sign-up → joins org → appears in list.
3. Admin changes Ali's role from employee to manager.
4. Manager Sara views her team (employees reporting to her).
5. Admin deactivates Ali (left company) — login blocked, data preserved.
6. Employee edits own phone/timezone/avatar.
7. Admin edits Ali's weekly capacity to 20 (part-time).

## 5. Database Tables
- `users` (see schema)
- `notifications` (for invites, joins)

## 6. API Endpoints

| Method | Endpoint | Purpose | Roles |
|---|---|---|---|
| GET | `/api/users` | List users | Manager (team), Admin (all) |
| GET | `/api/users/:id` | Single profile + stats | Self, Manager (team), Admin |
| POST | `/api/users/invite` | Invite via Clerk | Manager, Admin |
| PATCH | `/api/users/:id` | Edit user (basic or full) | Self (basic), Admin (full) |
| POST | `/api/users/:id/deactivate` | Deactivate | Admin |
| POST | `/api/users/:id/reactivate` | Reactivate | Admin |
| GET | `/api/users/me` | Current user profile | All |
| PATCH | `/api/users/me` | Update own profile | All |

### POST /api/users/invite
Body (Zod):
```ts
{
  email: z.string().email(),
  fullName: z.string().min(2).max(80),
  role: z.enum(['admin', 'manager', 'employee']),
  managerId: z.string().optional(),
  department: z.string().optional(),
  designation: z.string().optional(),
  weeklyCapacityHours: z.number().int().min(1).max(80).default(40),
}

Manager can only invite role: 'employee'.

Server creates Clerk invitation via clerkClient.organizations.createOrganizationInvitation.

Wait for organizationMembership.created webhook from Clerk to insert users row.

PATCH /api/users/:id (Admin)

PATCH /api/users/:id (Admin)
Editable fields: fullName, role, managerId, department, designation, employeeId, phone, timezone, weeklyCapacityHours, workingDays, isActive

Role change: if demoting last admin → 403.

Manager change: if managerId = self → 403.

PATCH /api/users/me (self)
Editable: fullName, phone, avatarUrl, timezone

Cannot change role, manager, department, capacity.

7. UI Pages & Components
Pages:

/team/users — list (table)

/team/users/:id — detail profile

Components:

UsersTable — columns: avatar+name, email, role badge, manager, department, status, actions

UserRoleBadge — color per role

UserStatusBadge — active/inactive

InviteUserDialog — modal with email + role + manager + dept

EditUserDialog — Admin full edit

ProfileEditForm — self edit (basic fields only)

UserProfileCard — avatar, name, role, dept, contact

UserStatsSection — this week hours, last submission, recent entries

DeactivateConfirmDialog

8. Business Logic
Invite Flow
Admin opens invite dialog, fills email + role + manager.

Server: check role permission → call Clerk createOrganizationInvitation.

Clerk sends email.

User clicks → Clerk sign-up → joins org.

Clerk webhook organizationMembership.created → server inserts users row
with role from invitation metadata + manager + etc.

Admin receives in-app notification: "Ali joined".

Profile Update (Admin)
Role change: check admin count if demoting.

Manager change: check managerId is an active user with role manager or admin.

Deactivation: set is_active = false + Clerk banUser.

Deactivation Effects
Clerk: user banned → cannot sign in.

DB: is_active = false.

Past timesheets/entries retained.

Timesheet approvals pending for that user → still approvable.

Reactivation
Clerk: unbanUser.

DB: is_active = true.

Last-Admin Protection

async function canDemoteAdmin(userId, orgId) {
  const admins = await db.select().from(users)
    .where(and(eq(users.organizationId, orgId), eq(users.role, 'admin'), eq(users.isActive, true)));
  return admins.length > 1 || admins[0].id !== userId;
}
Same check for deactivation.

Manager's Team Query
const team = await db.select().from(users)
  .where(and(
    eq(users.organizationId, orgId),
    eq(users.managerId, managerUserId)
  ));
  9. Edge Cases
Case	Behavior
Invite existing email	Clerk returns 409 — show "already invited or member"
Invite with managerId = self	403
Deactivate last admin	403
Demote last admin	403
Change role to manager without reports	Allowed (manager with 0 reports)
Manager invites admin	403 (manager can only invite employee)
Employee tries to view others	403
Manager tries to view non-team user	403
Deactivated user in project member list	Hidden from dropdown, historical entries intact
Manager deactivated	Reports' manager_id orphaned — Admin should reassign
Self-edit timezone	Allowed — affects new entries only
Email change	Not allowed via app — must be done by Clerk Admin
10. Validation (Zod)

export const inviteUserSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(80),
  role: z.enum(['admin', 'manager', 'employee']),
  managerId: z.string().optional(),
  department: z.string().max(50).optional(),
  designation: z.string().max(50).optional(),
  weeklyCapacityHours: z.number().int().min(1).max(80).default(40),
});

export const updateUserAdminSchema = z.object({
  fullName: z.string().min(2).max(80).optional(),
  role: z.enum(['admin', 'manager', 'employee']).optional(),
  managerId: z.string().nullable().optional(),
  department: z.string().max(50).nullable().optional(),
  designation: z.string().max(50).nullable().optional(),
  employeeId: z.string().max(20).nullable().optional(),
  phone: z.string().max(20).nullable().optional(),
  timezone: z.string().optional(),
  weeklyCapacityHours: z.number().int().min(1).max(80).optional(),
  workingDays: z.array(z.number().int().min(0).max(6)).optional(),
});

export const updateSelfSchema = z.object({
  fullName: z.string().min(2).max(80).optional(),
  phone: z.string().max(20).nullable().optional(),
  avatarUrl: z.string().url().nullable().optional(),
  timezone: z.string().optional(),
});
11. Clerk Webhook
Endpoint: /api/webhooks/clerk (bypass Clerk middleware).
Events:

organizationMembership.created → upsert organizations row + insert users row
  (user details fetched via clerkClient). Role = invitation public metadata `role`,
  else mapped from Clerk org role (`org:admin` → admin, `org:manager` → manager),
  else 'employee'. Notifies active admins (`user_joined`).
  If the user is already active in the org, only email/name/avatar are refreshed
  (DB role is the source of truth).

organizationMembership.deleted → soft-delete (is_active=false) in that org

user.created → no-op (wait for membership event)

user.deleted → soft-delete (is_active=false)

user.updated → sync email/name/avatar

Verify signature (Svix) with CLERK_WEBHOOK_SECRET. Implementation:
app/api/webhooks/clerk/route.ts + lib/clerk-sync.ts.

Invitation public metadata keys (set by POST /api/users/invite in Phase 2):
`{ role, managerId?, department?, designation?, weeklyCapacityHours? }` —
validated with Zod on receipt; invalid managerId is ignored.

12. Deliverables Checklist
□ Clerk webhook handler
□ API: list, single, invite, patch, deactivate, reactivate, me
□ UsersTable, InviteUserDialog, EditUserDialog
□ User detail page with stats
□ Profile edit (self)
□ Last-admin protection helper
□ Permission helpers: canViewUser, canEditUser
□ Seed: 1 admin, 1 manager, 2 employees with manager_id set


