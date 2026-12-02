# Notifications — FocusTracker

## 1. Overview
In-app notification center. Bell icon in header with unread count.
Dropdown with recent notifications + full page.

**Module Owner:** Notifications (cross-cutting)
**Routes:** Header bell (no dedicated route in v1; `/notifications` full page optional)
**Data:** `notifications` table

## 2. Roles & Permissions
- All users: view own notifications, mark read
- No one: view others' notifications

## 3. Notification Types (v1)

| Type | Trigger | Recipient | Link |
|---|---|---|---|
| `timesheet_submitted` | Employee submits | Manager | `/team/timesheet-approvals?week=...` |
| `timesheet_approved` | Manager approves | Employee | `/track/timesheet?week=...` |
| `timesheet_rejected` | Manager rejects | Employee | `/track/timesheet?week=...` |
| `timesheet_unlocked` | Manager unlocks | Employee | `/track/timesheet?week=...` |
| `user_joined` | New member accepts invite | Admin + Manager | `/team/users/:id` |
| `attendance_corrected` | Manager corrects | Employee | `/attendance?date=...` |
| `project_member_added` | Added to project | Employee | `/track/projects/:id` |
| `agent_key_generated` | Self generates key | Self | `/settings/desktop-agent` |

## 4. Core Concepts
- **Unread count:** `COUNT(*) WHERE recipient_id = me AND is_read = false`
- **Polling:** Client polls every 30s for new notifications
- **Mark read:** Single or all
- **Click behavior:** Opens link + marks read

## 5. API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/notifications?unreadOnly&page` | List (paginated, 20/page) |
| GET | `/api/notifications/count` | Unread count (for badge) |
| PATCH | `/api/notifications/:id/read` | Mark single read |
| POST | `/api/notifications/mark-all-read` | Mark all read |

## 6. UI Components

**Header:**
- `NotificationBell` — bell icon + red badge
- `NotificationDropdown` — list last 10 + "Mark all as read" + "View all"

**Full page:**
- `NotificationsPage` — all notifications with filters (All/Unread)

## 7. Business Logic

### Creation
Server-side helper `createNotification(payload)` called from:
- TimeSheet actions (submit, approve, reject, unlock)
- User actions (invite accepted, corrections)
- Project actions (member added)
- Settings (key generated)

### Mark as Read Behavior
- Clicking a notification:
  1. `PATCH /:id/read` (fire and forget)
  2. Navigate to `link`
  3. Invalidate queries

## 8. Edge Cases
| Case | Behavior |
|---|---|
| No notifications | Empty state in dropdown |
| Unread > 99 | Badge shows "99+" |
| Notification link to deleted resource | Navigate → 404 page |
| Mark read on already-read | Idempotent 200 |
| Poll fails (network) | Silent — retry next interval |

## 9. Deliverables Checklist
- [x] API: list, count, mark read, mark all (built in Phase 6)
- [x] createNotification helper (built in Phase 1)
- [x] NotificationBell, NotificationDropdown
- [x] Mark as read / mark all read