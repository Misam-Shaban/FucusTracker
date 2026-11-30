# FocusTracker — Master Documentation

## Project Overview

FocusTracker is an internal company time tracking and productivity monitoring
web application. It is inspired by TimeCamp's feature set but is custom-built
for internal company use only. No client/billing features in v1.

**Status:** Single-tenant now, architected for multi-tenant SaaS later.

## Final Module List (v1)

1. **Track → TimeSheet** — Users log time (manual, timer, desktop agent)
2. **Track → Projects** — Admin/Manager create projects
3. **Reports → Time** — Summary, Details, By Day
4. **Reports → Computer Activities** — Summary, Sites & Apps, Categories, Screenshots
5. **Attendance** — Calendar, Time Clock, Away Time
6. **Team → Users** — User management, roles, profiles
7. **Team → TimeSheet Approvals** — Manager approval queue
8. **Dashboard** — Role-based landing page
9. **Settings** — Org settings + User settings
10. **Notifications** — In-app notification center

## Out of Scope (v1)

- Tasks (schema exists as nullable, no UI)
- Clients (internal company only)
- Billing / Invoicing
- Leave management
- Audit logs (UI)
- Third-party integrations
- Email notifications (only in-app in v1)
- Mobile app

## Tech Stack (LOCKED)

| Layer | Technology | Notes |
|---|---|---|
| Framework | Next.js 14+ (App Router) | TypeScript, strict mode |
| Language | TypeScript | No JavaScript |
| Auth | Clerk | Email/Password + Google + Microsoft SSO + Organizations |
| Database | Supabase (PostgreSQL) | RLS enabled, JWT from Clerk |
| ORM | Drizzle ORM | Type-safe, server-side only |
| Hosting | Vercel | Serverless |
| UI | TailwindCSS + shadcn/ui | Radix primitives under the hood |
| Data Fetching | TanStack Query v5 | Client-side cache |
| Validation | Zod | Shared client + server |
| Forms | React Hook Form + Zod | |
| Charts | Recharts | For reports |
| Date/Time | date-fns + date-fns-tz | Timezone-aware |
| Icons | lucide-react | |
| Notifications (toast) | sonner | |
| State (rare) | Zustand | Only if needed |

## Documentation Structure

/docs
00-README.md (this file)
01-architecture.md (folder structure, auth flow, patterns)
02-database-schema.md (all tables, RLS policies)
03-roles-permissions.md (RBAC matrix, permission helpers)
04-build-order.md (what to build first)
modules/
timesheet.md 
projects.md
reports-time.md
reports-computer-activities.md
attendance.md
team-users.md
team-timesheet-approvals.md
dashboard.md
settings.md
notifications.md

## For Claude Code — How to Use These Docs

1. **Read 00, 01, 02, 03 first** — foundational architecture.
2. **Read 04-build-order.md** — build in that sequence.
3. **Read each module doc before building it** — do not skip.
4. **Follow exact file paths** mentioned in module docs — do not invent new structure.
5. **When in doubt, check `03-roles-permissions.md`** for role-based access.
6. **All API routes and Server Actions must validate with Zod.**
7. **All DB queries must filter by `organization_id` (from Clerk session).**
8. **Never expose `organization_id` or `user_id` as client-sendable input.**

## Backend API Note

v1 has no separate backend service. Next.js handles:
- **Server Actions** for mutations (create/update/delete)
- **Route Handlers** (`app/api/...`) for TanStack Query GET requests
- **Route Handlers** for Desktop Agent ingest (`/api/agent/*`) — separate auth

Desktop Agent is a **separate deliverable** — docs in `/docs-desktop-agent/`
(to be written later). Its API contract will be defined in
`modules/reports-computer-activities.md` (data producer side).

## Conventions

- **Files:** kebab-case (`time-entry.actions.ts`)
- **Components:** PascalCase (`TimesheetWeekGrid`)
- **DB tables:** snake_case plural (`time_entries`)
- **API routes:** kebab-case (`/api/time-entries`)
- **Query keys:** see `01-architecture.md`
- **No `any` type anywhere** — use `unknown` + Zod parse
- **All dates stored UTC** (timestamptz), displayed in user's timezone