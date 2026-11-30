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

## Permission Helpers (`lib/permissions.ts`)

```ts
import { auth } from '@clerk/nextjs/server';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

export type Role = 'admin' | 'manager' | 'employee';

export async function getCurrentUser() {
  const { userId, orgId } = await auth();
  if (!userId || !orgId) throw new Error('Unauthenticated');
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u || !u.isActive) throw new Error('User not found or inactive');
  return u; // { id, organizationId, role, managerId, ... }
}

export function requireRole(user, allowed: Role[]) {
  if (!allowed.includes(user.role)) throw new ForbiddenError();
}

export async function isDirectReport(managerId: string, employeeId: string) {
  const [e] = await db.select({ managerId: users.managerId })
    .from(users).where(eq(users.id, employeeId)).limit(1);
  return e?.managerId === managerId;
}

export async function canViewUser(viewer, targetUserId: string) {
  if (viewer.id === targetUserId) return true;
  if (viewer.role === 'admin') return true;
  if (viewer.role === 'manager' && await isDirectReport(viewer.id, targetUserId)) return true;
  return false;
}

export async function canApproveTimesheet(approver, timesheetUserId: string) {
  if (approver.id === timesheetUserId) {
    return approver.role === 'admin'; // only admin can approve own
  }
  if (approver.role === 'admin') return true;
  if (approver.role === 'manager' && await isDirectReport(approver.id, timesheetUserId)) return true;
  return false;
}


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
System must always have ≥ 2 active admins.

user.role_change action: if demoting an admin, check active admin count > 1. Else 403.

user.deactivate action: same check if user is admin.