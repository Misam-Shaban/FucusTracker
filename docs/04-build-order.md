# Build Order (Claude Code — Follow This Sequence)

Har step ke baad: `pnpm build` pass karein. Next step par tabhi jayein.

## Phase 0 — Setup (1 din)
1. Next.js 14 (App Router) + TypeScript strict + TailwindCSS init
2. shadcn/ui install + init (zinc theme)
3. Clerk install + middleware + sign-in/sign-up pages
4. Supabase project create + connection string in .env
5. Drizzle ORM install + drizzle.config.ts + lib/db/index.ts
6. Base layouts: (auth) route group, (dashboard) route group with sidebar shell
7. lib/utils.ts, lib/query-keys.ts, lib/week.ts, lib/time.ts
8. Provider wrappers: ClerkProvider, QueryClientProvider, sonner Toaster

## Phase 1 — Foundation (1-2 din)
9. All Drizzle schemas in lib/db/schema/*.ts (per 02-database-schema.md)
10. Generate migration + `drizzle-kit push`
11. Enable RLS + policies in Supabase (SQL editor — copy from doc)
12. lib/permissions.ts — getCurrentUser, requireRole, canViewUser, canApproveTimesheet
13. lib/auth.ts — Clerk helpers
14. Seed script: 1 org, 3 users (admin/manager/employee), 2 projects, sample timesheets

**Test:** Login as each role, verify org isolation via manual DB query.

## Phase 2 — Users & Projects (2 din)
15. modules/team-users.md — full build
16. modules/projects.md — full build

**Test:** Admin invites user, creates project, assigns member. Manager creates project.

## Phase 3 — TimeSheet (2-3 din)
17. modules/timesheet.md — full build (weekly grid, timer, entries, submit)

**Test:** Employee adds entry, timer start/stop, submit. Manager sees it.

## Phase 4 — Approvals (1 din)
18. modules/team-timesheet-approvals.md — full build

**Test:** Manager approves, employee gets notification.

## Phase 5 — Attendance (2 din)
19. modules/attendance.md — full build

**Test:** Clock in/out, calendar, away time.

## Phase 6 — Dashboard & Notifications (1 din)
20. modules/notifications.md — full build
21. modules/dashboard.md — full build

## Phase 7 — Reports (3-4 din)
22. modules/reports-time.md — full build
23. modules/reports-computer-activities.md — full build + agent ingest API

**Note:** Reports ke liye activity_samples data chahiye. Abhi seed script
se dummy data daalein (Desktop Agent baad mein aayega).

## Phase 8 — Settings (1 din)
24. modules/settings.md — full build

## Phase 9 — Polish (2 din)
25. Loading states, error boundaries, empty states
26. Unit tests: week.ts, permissions.ts, validations
27. Final `pnpm build` + Vercel deploy

## Phase 10 — Desktop Agent (separate deliverable)
28. Agent ke liye docs `/docs-desktop-agent/` (baad mein)
29. Agent web app ke `/api/agent/*` endpoints se baat karega

## Rule
- Ek phase complete hone par git commit
- Foundation (00–03) ka koi bhi decision change karna ho → user se pooch
- Har module ke doc ka "Deliverables Checklist" follow karein