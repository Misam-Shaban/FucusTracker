# Team → TimeSheet Approvals — FocusTracker

## 1. Overview
Manager's centralized approval queue. Lists all submitted timesheets
across team + weeks. Bulk approve, reject with reason, unlock.

**Module Owner:** Team → TimeSheet Approvals
**Primary Users:** Manager (team), Admin (all)
**Backend Reuse:** Uses `timesheets` + `time_entries` tables. Approve/reject
logic is same as TimeSheet module — this UI is the queue view.

## 2. Roles & Permissions
- Manager: own team's timesheets
- Admin: all org timesheets
- Employee: **no access** (redirect /403)

## 3. Core Concepts
- **Pending:** `status = 'submitted'`
- **Approved:** `status = 'approved'`
- **Rejected:** `status = 'rejected'` (visible for tracking; user re-edits → resubmits)
- **Unlocked:** Manager can unlock submitted/approved → back to draft

## 4. User Stories
1. Manager opens approvals → sees 5 pending timesheets (team, all weeks).
2. Manager clicks one → opens TimeSheet detail view (reuse component).
3. Manager approves 3 in bulk via checkbox + "Approve Selected".
4. Manager rejects 1 with predefined reason "Incorrect hours".
5. Manager unlocks a previously-approved week (employee reported mistake).
6. Employee gets notification for approve/reject.
7. Manager sees "Last 5 approvals" history tab.

## 5. API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/team/timesheet-approvals?status&weekStart&userId&page` | Queue list |
| POST | `/api/timesheets/:weekStart/submit` | (already in timesheet module — reference) |
| POST | `/api/timesheets/:weekStart/approve` | Approve single |
| POST | `/api/timesheets/:weekStart/reject` | Reject single |
| POST | `/api/timesheets/:weekStart/unlock` | Unlock |
| POST | `/api/team/timesheet-approvals/bulk-approve` | Bulk approve |
| GET | `/api/team/timesheet-approvals/history?page` | Approval history |

### GET /api/team/timesheet-approvals
Query params:
- `status` (pending/approved/rejected/all) — default pending
- `weekStart` (optional)
- `userId` (optional, role-scoped)
- `page` (default 1, 20/page)

Response:
```ts
{
  items: Array<{
    timesheetId, userId, fullName, avatarUrl,
    weekStartDate, totalSeconds, entryCount,
    status, submittedAt, approvedAt, rejectionReason,
    hasOvertime: boolean
  }>,
  total, page, pageSize
}

Role scope:

Manager: users.manager_id = me.id

Admin: all

POST /api/team/timesheet-approvals/bulk-approve
Body:
{ timesheetIds: string[] } // max 50
Rules:

Each timesheet must be submitted.

Manager must have permission for each.

Partial success allowed — return { approved: [...], failed: [{id, reason}] }.

Send in-app notification per approved timesheet.

POST /api/timesheets/:weekStart/reject
Body:
{
  reason: z.enum(['incorrect_hours', 'missing_project', 'overlap_issue', 'insufficient_details', 'other']),
  note?: string (max 300, required if reason='other')
}
6. UI Pages & Components
Pages:

/team/timesheet-approvals — queue

Components:

ApprovalsQueue — tabs (Pending / Approved / Rejected / All)

ApprovalsTable — checkbox column, employee, week, total, status badge, submitted, actions

BulkApproveBar — appears when ≥1 selected

ApprovalDetailDrawer — opens TimeSheetWeekGrid in read-only mode + action buttons

RejectDialog — reason select + optional note

ApproveConfirmDialog — summary + confirm

UnlockButton — with confirm

ApprovalHistoryTab — list of past decisions with timestamps

OvertimeBadge — shows if week > capacity

StatusBadge — reused from timesheet module

7. Business Logic
Approve (single)
Same as TimeSheet module logic:

Permission check (canApproveTimesheet).

Status must be submitted.

Set status = 'approved', approved_by, approved_at.

Create notification: type = 'timesheet_approved' to employee with link.

Audit log.

Reject (single)
Permission check.

Status must be submitted.

Set status = 'rejected', rejection_reason.

Create notification: type = 'timesheet_rejected' with reason.

Audit log.

Employee can now edit + resubmit.

Bulk Approve
Validate all IDs in one transaction.

For each: permission check, status check, approve.

Partial success returned.

Invalidate query caches.

Unlock
Permission check.

Status must be submitted or approved.

Set status = 'draft', submitted_at = null, approved_at = null, approved_by = null.

Notify employee.

Audit log.

Manager's Own Timesheet
Manager cannot approve own timesheet.

If manager opens own in queue → shows "Approval by Admin required" disabled button.

Admin queue includes manager's own submitted timesheet.

Overtime Detection
For each timesheet row, compute totalSeconds > user.weeklyCapacityHours * 3600.

Show badge.

Notification Recipients
Approve → employee

Reject → employee

Unlock → employee

Bulk approve → each employee

8. Edge Cases
Case	Behavior
Manager approves own	403 (only Admin can)
Approve already-approved	409 "Already approved"
Reject without reason	400
Bulk approve with mixed valid/invalid	Partial success + toast
Bulk approve > 50	400 "Max 50 at a time"
Unlock after approve	Allowed (Manager/Admin)
Team member deactivated mid-approval	Timesheet still approvable
Manager has 0 pending	Empty state with friendly message
Network fail mid-bulk	Server processes atomically per-item; client re-fetches
Timesheet has 0 entries	Should not be possible (submit blocks 0)
9. Validation
export const bulkApproveSchema = z.object({
  timesheetIds: z.array(z.string().uuid()).min(1).max(50),
});

export const rejectTimesheetSchema = z.object({
  reason: z.enum(['incorrect_hours', 'missing_project', 'overlap_issue', 'insufficient_details', 'other']),
  note: z.string().max(300).optional(),
}).refine(d => d.reason !== 'other' || (d.note && d.note.length > 0), {
  message: 'Note is required for "Other" reason'
});
10. Deliverables Checklist
□ API: queue list, bulk approve, history
□ Approve/reject/unlock actions (reference from timesheet module — must already exist)
□ Notification creation on each action
□ ApprovalsQueue, ApprovalsTable, BulkApproveBar
□ ApprovalDetailDrawer (reuse TimesheetWeekGrid read-only)
□ RejectDialog, ApproveConfirmDialog, UnlockButton
□ History tab
□ OvertimeBadge
□ Seed: pending + approved + rejected timesheets
□ Employee redirect from this route