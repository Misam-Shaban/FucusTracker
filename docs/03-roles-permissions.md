# Roles & Permissions (RBAC)

## Roles

| Role | Scope | Set By |
|---|---|---|
| `admin` | Whole org | Clerk Dashboard / Admin UI |
| `manager` | Own team (direct reports) | Clerk Dashboard / Admin UI |
| `employee` | Self only | Clerk Dashboard / Admin UI |

## Permission Matrix

| Resource / Action | Employee | Manager | Admin |
|---|---|---|---|
| **TimeSheet** | | | |
| View own timesheet | ✅ | ✅ | ✅ |
| Edit own entries (draft/rejected) | ✅ | ✅ | ✅ |
| Edit own entries (submitted/approved) | ❌ | ✅ (own, via unlock) | ✅ |
| Submit own timesheet | ✅ | ✅ | ✅ |
| View team timesheets | ❌ | ✅ | ✅ |
| Approve/reject team timesheets | ❌ | ✅ | ✅ |
| Approve/reject own timesheet | ❌ | ❌ | ✅ (only admins) |
| Unlock team timesheet | ❌ | ✅ | ✅ |
| **Projects** | | | |
| View assigned projects | ✅ | ✅ | ✅ |
| View all projects | ❌ | ✅ | ✅ |
| Create/edit/archive projects | ❌ | ✅ | ✅ |
| Assign project members | ❌ | ✅ (own projects) | ✅ |
| **Reports → Time** | | | |
| View own | ✅ | ✅ | ✅ |
| View team | ❌ | ✅ | ✅ |
| View all | ❌ | ❌ | ✅ |
| **Reports → Activities** | | | |
| View own samples/screenshots | ✅ | ✅ | ✅ |
| View team samples/screenshots | ❌ | ✅ | ✅ |
| View all | ❌ | ❌ | ✅ |
| Disable screenshots for self | ⚠️ (if org allows) | ⚠️ | ✅ |
| **Attendance** | | | |
| Clock in/out self | ✅ | ✅ | ✅ |
| View own attendance | ✅ | ✅ | ✅ |
| View team attendance | ❌ | ✅ | ✅ |
| Correct attendance (self) | ❌ (request) | ✅ (team) | ✅ |
| Set office hours/holidays | ❌ | ❌ | ✅ |
| **Team → Users** | | | |
| View own profile | ✅ | ✅ | ✅ |
| Edit own basic profile | ✅ | ✅ | ✅ |
| View team profiles | ❌ | ✅ | ✅ |
| View all users | ❌ | ❌ | ✅ |
| Invite users | ❌ | ✅ (employees only) | ✅ |
| Change role/manager/dept | ❌ | ❌ | ✅ |
| Deactivate users | ❌ | ❌ | ✅ |
| **Team → Approvals** | | | |
| Access approval queue | ❌ | ✅ (team) | ✅ (all) |
| Bulk approve | ❌ | ✅ | ✅ |
| **Dashboard** | | | |
| See own widget | ✅ | ✅ | ✅ |
| See team widgets | ❌ | ✅ | ✅ |
| See org widgets | ❌ | ❌ | ✅ |
| **Settings** | | | |
| View/edit own profile/prefs | ✅ | ✅ | ✅ |
| View org settings | ❌ | ❌ | ✅ |
| Edit org settings | ❌ | ❌ | ✅ |
| Manage activity categories | ❌ | ❌ | ✅ |
| Manage screenshots retention | ❌ | ❌ | ✅ |
| **Notifications** | | | |
| View own notifications | ✅ | ✅ | ✅ |

## Helpers

**Role source of truth:** DB `users.role`. Clerk org roles are synced for display only.

### Session helpers (`lib/auth.ts`)

```ts
// Clerk session IDs or throws UnauthenticatedError (no session / no active org)
export async function requireAuth(): Promise<{ userId: string; orgId: string }>

// DB row for the signed-in user in the ACTIVE org (cached per request).
// Throws ForbiddenError if no row (webhook not received yet) or inactive.
export const getCurrentUser: () => Promise<User>
```

### Permission helpers (`lib/permissions.ts`)
Imports `getCurrentUser` from `lib/auth.ts` (re-exported, not duplicated).
All lookups are scoped to the actor's `organizationId`.

```ts
export type Role = 'admin' | 'manager' | 'employee';
type Actor = Pick<User, 'id' | 'organizationId' | 'role'>;

export function hasRole(user: Actor, allowed: readonly Role[]): boolean
export function requireRole(user: Actor, allowed: readonly Role[]): void // throws ForbiddenError

// org-scoped; a user is never their own direct report
export async function isDirectReport(managerId: string, employeeId: string, organizationId: string)

// self → true; admin → any user in the same org; manager → direct reports; else false
export async function canViewUser(viewer: Actor, targetUserId: string)

// own timesheet → admin only; admin → anyone in org; manager → direct reports; else false
export async function canApproveTimesheet(approver: Actor, timesheetUserId: string)
```

Errors (`lib/errors.ts`): `UnauthenticatedError` (401), `ForbiddenError` (403),
`NotFoundError` (404); `errorResponse(error)` maps them (and ZodError → 400) for Route Handlers.


Enforcement Points (Where to Check)
Layer	What to Check
middleware.ts	Authenticated? Has org?
Server Action	getCurrentUser() + requireRole() + resource ownership
Route Handler (GET)	getCurrentUser() + role check + row-level filter in query
DB query	Always where(eq(table.organizationId, user.organizationId))
RLS	Org isolation only (backstop)
Rule: RLS is a safety net, not the primary gate. App logic must
explicitly check permissions. Never rely on RLS for "manager can only see
team" — filter in the query.

Last-Admin Protection
System must always have **≥ 1 active admin** (the org can never be left without an admin).

user.role_change action: if demoting an admin, check active admin count > 1
(i.e. at least one other active admin remains). Else 403.

user.deactivate action: same check if user is admin.