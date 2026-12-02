# FocusTracker — Testing Package

This package holds everything a tester needs to check FocusTracker v1, an internal
web app for time tracking, attendance and productivity monitoring.

## What's in the package

| File / folder | What it is |
|---|---|
| `README.md` | This overview |
| `TESTING-GUIDE.md` | Setup, test accounts and roles, automated tests, manual test steps for every module, curl tests for the Desktop Agent API, and security checks |
| `test-cases.csv` | 100+ test cases with columns for status, tester, date and notes. Open it in Excel or Google Sheets and fill it in as you test |
| `docs/` | The product specification. Each test case links back to a module doc here |

## Modules covered

| # | Module | Route | Spec |
|---|---|---|---|
| 1 | Dashboard | `/` | `docs/modules/dashboard.md` |
| 2 | TimeSheet (entries, timer, submit) | `/track/timesheet` | `docs/modules/timesheet.md` |
| 3 | Projects | `/track/projects` | `docs/modules/projects.md` |
| 4 | Reports → Time | `/reports/time` | `docs/modules/reports-time.md` |
| 5 | Reports → Computer Activities | `/reports/computer-activities` | `docs/modules/reports-computer-activities.md` |
| 6 | Attendance | `/attendance` | `docs/modules/attendance.md` |
| 7 | Team → Users | `/team/users` | `docs/modules/team-users.md` |
| 8 | Team → TimeSheet Approvals | `/team/timesheet-approvals` | `docs/modules/team-timesheet-approvals.md` |
| 9 | Settings (Org, Profile, Desktop Agent) | `/settings/...` | `docs/modules/settings.md` |
| 10 | Notifications | Header bell | `docs/modules/notifications.md` |

Also covered: the Desktop Agent API (`/api/agent/*`) and cross-cutting security
(role checks, organization isolation, input validation). The role rules are in
`docs/03-roles-permissions.md`.

## How to use it

1. Follow **Setup** in `TESTING-GUIDE.md` to run the app locally with test accounts.
2. Run the automated unit tests (`pnpm test`) as a quick health check.
3. Work through `test-cases.csv`. Start with the **High** priority rows.
4. For each row, fill in **Status** (`Pass`, `Fail`, `Blocked` or `Not Run`),
   **Tester**, **Date** and **Notes**. In **Notes**, write what you actually saw.
5. Log each failure as a bug. Include the test case ID, the role you were signed in
   as, and the steps to reproduce it.

## Roles used in testing

| Role | Can see and do |
|---|---|
| **Employee** | Only their own data |
| **Manager** | Their own data plus their direct reports |
| **Admin** | The whole organization, including settings |

Most test cases name a role. Sign in as that role before running the steps.

## Out of scope for v1

These features are not in v1, so don't log them as bugs: tasks UI, clients,
billing and invoicing, leave management, audit log UI, email notifications, the
mobile app, and the Desktop Agent application itself. The agent **API** is in
scope and is tested with curl.
