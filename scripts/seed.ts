/**
 * Seed script — `pnpm db:seed`
 *
 * Idempotent: safe to re-run (upserts; demo time entries for the two seeded
 * weeks are replaced). Reads Clerk (never writes to it).
 *
 * 1. Resolves the organization: SEED_ORG_ID → the single Clerk org → local demo org.
 * 2. Backfills real Clerk members into `users` (same logic as the webhook).
 * 3. Seeds demo users (1 admin, 1 manager, 2 employees), 2 projects + members,
 *    5 timesheets (draft / 2× submitted / approved / rejected) with entries across
 *    the last three weeks + matching approval audit rows (history tab), 4 default activity categories + rules, 1 holiday,
 *    current-week attendance (on time / late / half day / absent) + 1 manual away entry,
 *    ~6 days of desktop-agent activity samples (manager + employees), 1 screenshot
 *    metadata row (no file in Storage) and a dev agent API key (printed once).
 *
 * Demo users have synthetic IDs (`user_seed_*`) and cannot sign in.
 */
import { createClerkClient } from '@clerk/backend';
import { addMonths, format } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';
import { config } from 'dotenv';
import { and, eq, gte, inArray, like, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import {
  clerkUserToInfo,
  parseMembershipMetadata,
  upsertMember,
  upsertOrganization,
  type ClerkOrgInfo,
} from '@/lib/clerk-sync';
import { createCategoryMatcher } from '@/lib/agent/category-assign';
import { generateAgentKey } from '@/lib/agent/keys';
import {
  computeClockInStatus,
  computeClockOutStatus,
  computeEarlyMinutes,
  computeWorkedSeconds,
  expectedWorkSeconds,
} from '@/lib/attendance';
import type { Database } from '@/lib/db';
import * as schema from '@/lib/db/schema';
import { getWeekStart, getWeekStartDateKey, toDateKey } from '@/lib/week';

const {
  activityCategories,
  activitySamples,
  agentApiKeys,
  attendanceRecords,
  auditLogs,
  awayEntries,
  categoryRules,
  holidays,
  projectMembers,
  projects,
  screenshots,
  timeEntries,
  timesheets,
  users,
} = schema;

config({ path: '.env.local', quiet: true });

const LOCAL_ORG: ClerkOrgInfo = { id: 'org_seed_local', name: 'FocusTracker Demo', slug: null };

const SEED_USERS = {
  admin: {
    id: 'user_seed_admin',
    email: 'ayesha.khan@focustracker.test',
    fullName: 'Ayesha Khan',
    role: 'admin',
    designation: 'Operations Lead',
    employeeId: 'FT-001',
    phone: '+92 300 0000001',
  },
  manager: {
    id: 'user_seed_manager',
    email: 'sara.ahmed@focustracker.test',
    fullName: 'Sara Ahmed',
    role: 'manager',
    designation: 'Engineering Manager',
    employeeId: 'FT-002',
    phone: '+92 300 0000002',
  },
  employee1: {
    id: 'user_seed_employee_1',
    email: 'ali.raza@focustracker.test',
    fullName: 'Ali Raza',
    role: 'employee',
    designation: 'Software Engineer',
    employeeId: 'FT-003',
    phone: '+92 300 0000003',
  },
  employee2: {
    id: 'user_seed_employee_2',
    email: 'hina.malik@focustracker.test',
    fullName: 'Hina Malik',
    role: 'employee',
    designation: 'Product Designer',
    employeeId: 'FT-004',
    phone: '+92 300 0000004',
  },
} as const;

const DEFAULT_CATEGORIES = [
  {
    name: 'Development',
    color: '#3b82f6',
    productivityType: 'productive',
    rules: [
      ['app', 'Code.exe'],
      ['app', 'code'],
      ['app', 'idea64.exe'],
      ['domain', 'github.com'],
      ['domain', 'stackoverflow.com'],
    ],
  },
  {
    name: 'Communication',
    color: '#8b5cf6',
    productivityType: 'neutral',
    rules: [
      ['app', 'slack.exe'],
      ['app', 'ms-teams.exe'],
      ['domain', 'mail.google.com'],
      ['domain', 'outlook.office.com'],
    ],
  },
  {
    name: 'Browsing',
    color: '#f59e0b',
    productivityType: 'unproductive',
    rules: [
      ['domain', 'youtube.com'],
      ['domain', 'facebook.com'],
      ['domain', 'x.com'],
      ['domain', 'reddit.com'],
    ],
  },
  {
    name: 'Design',
    color: '#ec4899',
    productivityType: 'productive',
    rules: [
      ['app', 'Figma.exe'],
      ['domain', 'figma.com'],
      ['title_keyword', 'photoshop'],
    ],
  },
] as const;

/** [app, domain, window title, weight] — what the fake desktop agent "sees". */
const ACTIVITY_PROFILE: ReadonlyArray<readonly [string, string | null, string, number]> = [
  ['Code.exe', null, 'index.ts — focus-tracker — Visual Studio Code', 30],
  ['chrome.exe', 'github.com', 'Pull request #42 · focus-tracker · GitHub', 12],
  ['chrome.exe', 'stackoverflow.com', 'TypeScript generic constraints - Stack Overflow', 6],
  ['slack.exe', null, 'Slack | #engineering', 10],
  ['ms-teams.exe', null, 'Daily standup | Microsoft Teams', 5],
  ['chrome.exe', 'mail.google.com', 'Inbox (3) - Gmail', 6],
  ['Figma.exe', null, 'Dashboard redesign – Figma', 8],
  ['chrome.exe', 'docs.google.com', 'Sprint notes - Google Docs', 6],
  ['explorer.exe', null, 'File Explorer', 3],
  ['chrome.exe', 'youtube.com', 'Conference talk - YouTube', 4],
  ['chrome.exe', 'reddit.com', 'r/programming', 3],
];

/** Small deterministic PRNG (mulberry32) so re-seeding produces the same data. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T extends readonly [string, string | null, string, number]>(rows: readonly T[], r: number): T {
  const total = rows.reduce((a, row) => a + row[3], 0);
  let x = r * total;
  for (const row of rows) {
    x -= row[3];
    if (x < 0) return row;
  }
  return rows[rows.length - 1] as T;
}

const SEED_AGENT_DEVICE = 'Seed dev key';
const SEED_SCREENSHOT_FILE = 'seed-placeholder.jpg';

const DESCRIPTIONS = [
  'Sprint planning and ticket grooming',
  'Implemented API endpoints',
  'Code review and fixes',
  'Bug fixing — timesheet grid',
  'UI polish and accessibility pass',
  'Design review with team',
  'Wrote unit tests',
  'Refactored data layer',
] as const;

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

async function resolveOrg(clerk: ReturnType<typeof createClerkClient> | null) {
  const forced = process.env.SEED_ORG_ID?.trim();
  if (clerk) {
    if (forced) {
      const o = await clerk.organizations.getOrganization({ organizationId: forced });
      return { org: { id: o.id, name: o.name, slug: o.slug }, fromClerk: true };
    }
    const list = await clerk.organizations.getOrganizationList({ limit: 10 });
    if (list.data.length > 1) {
      const ids = list.data.map((o) => `${o.id} (${o.name})`).join(', ');
      throw new Error(`Multiple Clerk organizations found — set SEED_ORG_ID. Found: ${ids}`);
    }
    const o = list.data[0];
    if (o) return { org: { id: o.id, name: o.name, slug: o.slug }, fromClerk: true };
  } else if (forced) {
    return { org: { ...LOCAL_ORG, id: forced }, fromClerk: false };
  }
  return { org: LOCAL_ORG, fromClerk: false };
}

async function backfillClerkMembers(
  tx: Tx,
  clerk: ReturnType<typeof createClerkClient>,
  org: ClerkOrgInfo,
) {
  const memberships = await clerk.organizations.getOrganizationMembershipList({
    organizationId: org.id,
    limit: 100,
  });
  const synced: string[] = [];
  for (const m of memberships.data) {
    const userId = m.publicUserData?.userId;
    if (!userId) continue;
    const user = clerkUserToInfo(await clerk.users.getUser(userId));
    const result = await upsertMember(tx, {
      org,
      user,
      clerkRole: m.role,
      metadata: parseMembershipMetadata(m.publicMetadata),
    });
    synced.push(`${user.email} → ${result.role}${result.joined ? ' (new)' : ''}`);
  }
  return synced;
}

/** UTC instant for a local wall-clock time on a `yyyy-MM-dd` date. */
const at = (dateKey: string, hhmm: string, tz: string) =>
  fromZonedTime(`${dateKey}T${hhmm}:00`, tz);

/** Calendar-date arithmetic on a `yyyy-MM-dd` key. */
const addDaysKey = (key: string, days: number) =>
  toDateKey(new Date(at(key, '12:00', 'UTC').getTime() + days * 86_400_000), 'UTC');

/** `yyyy-MM-dd` keys for Mon–Fri of the week starting at `weekStartKey`. */
function weekdayKeys(weekStartKey: string, tz: string): string[] {
  const monNoon = at(weekStartKey, '12:00', tz).getTime();
  return [0, 1, 2, 3, 4].map((i) => toDateKey(new Date(monNoon + i * 86_400_000), tz));
}

async function main() {
  const dbUrl = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  if (!dbUrl) throw new Error('Set DIRECT_DATABASE_URL or DATABASE_URL in .env.local');

  const client = postgres(dbUrl, { prepare: false, max: 1 });
  const db: Database = drizzle(client, { schema });
  const clerk = process.env.CLERK_SECRET_KEY
    ? createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })
    : null;

  try {
    const { org, fromClerk } = await resolveOrg(clerk);
    console.log(`Organization: ${org.name} (${org.id})${fromClerk ? ' [Clerk]' : ' [local]'}`);

    const summary = await db.transaction(async (tx) => {
      const { timezone: tz } = await upsertOrganization(tx, org);

      // 1. Real Clerk members
      const realMembers = fromClerk && clerk ? await backfillClerkMembers(tx, clerk, org) : [];

      // 2. Demo users (manager first — employees reference her)
      const managerId = SEED_USERS.manager.id;
      for (const u of [
        SEED_USERS.admin,
        SEED_USERS.manager,
        SEED_USERS.employee1,
        SEED_USERS.employee2,
      ]) {
        const values = {
          organizationId: org.id,
          email: u.email,
          fullName: u.fullName,
          role: u.role,
          designation: u.designation,
          employeeId: u.employeeId,
          phone: u.phone,
          department: u.role === 'admin' ? 'Operations' : 'Engineering',
          managerId: u.role === 'employee' ? managerId : null,
          timezone: tz,
          isActive: true,
        };
        await tx
          .insert(users)
          .values({ id: u.id, ...values })
          .onConflictDoUpdate({ target: users.id, set: values });
      }

      // 3. Projects + members
      const projectDefs = [
        {
          code: 'WEB',
          name: 'Website Revamp',
          description: 'Marketing website redesign and rebuild.',
          color: '#3b82f6',
          isBillableDefault: true,
          budgetHours: 400,
          members: [
            [SEED_USERS.manager.id, 'lead'],
            [SEED_USERS.employee1.id, 'member'],
            [SEED_USERS.employee2.id, 'member'],
          ],
        },
        {
          code: 'INT',
          name: 'Internal Tools',
          description: 'FocusTracker and other internal tooling.',
          color: '#10b981',
          isBillableDefault: false,
          budgetHours: null,
          members: [
            [SEED_USERS.manager.id, 'lead'],
            [SEED_USERS.employee1.id, 'member'],
          ],
        },
      ] as const;

      const projectIds: Record<'WEB' | 'INT', { id: string; billable: boolean }> = {
        WEB: { id: '', billable: true },
        INT: { id: '', billable: false },
      };
      for (const p of projectDefs) {
        const values = {
          organizationId: org.id,
          name: p.name,
          code: p.code,
          description: p.description,
          color: p.color,
          isBillableDefault: p.isBillableDefault,
          budgetHours: p.budgetHours,
          status: 'active' as const,
          createdBy: SEED_USERS.admin.id,
        };
        const [row] = await tx
          .insert(projects)
          .values(values)
          .onConflictDoUpdate({ target: [projects.organizationId, projects.code], set: values })
          .returning({ id: projects.id });
        if (!row) throw new Error(`Failed to upsert project ${p.code}`);
        projectIds[p.code] = { id: row.id, billable: p.isBillableDefault };
        await tx
          .insert(projectMembers)
          .values(
            p.members.map(([userId, roleInProject]) => ({
              organizationId: org.id,
              projectId: row.id,
              userId,
              roleInProject,
            })),
          )
          .onConflictDoNothing();
      }

      // 4. Timesheets + time entries (last week + current week)
      const now = new Date();
      const todayKey = toDateKey(now, tz);
      const currentWeekKey = getWeekStartDateKey(now, tz);
      const lastWeekKey = getWeekStartDateKey(
        new Date(getWeekStart(now, tz).getTime() - 3 * 86_400_000),
        tz,
      );
      const twoWeeksAgoKey = getWeekStartDateKey(
        new Date(getWeekStart(now, tz).getTime() - 10 * 86_400_000),
        tz,
      );
      const seededWeeks = [twoWeeksAgoKey, lastWeekKey, currentWeekKey];

      const demoUserIds = [SEED_USERS.employee1.id, SEED_USERS.employee2.id];
      await tx
        .delete(timeEntries)
        .where(
          and(
            inArray(timeEntries.userId, demoUserIds),
            inArray(timeEntries.weekStartDate, seededWeeks),
          ),
        );

      let descIdx = 0;
      const buildEntries = (userId: string, weekKey: string, startHHMM: '09:00' | '08:30') => {
        const rows: (typeof timeEntries.$inferInsert)[] = [];
        for (const [dayIdx, dayKey] of weekdayKeys(weekKey, tz).entries()) {
          if (dayKey > todayKey) continue;
          const blocks: [string, string, 'WEB' | 'INT'][] = [
            [startHHMM, '13:00', dayIdx % 2 === 0 ? 'WEB' : 'INT'],
            ['14:00', '17:30', userId === SEED_USERS.employee2.id ? 'WEB' : 'INT'],
          ];
          for (const [from, to, code] of blocks) {
            const start = at(dayKey, from, tz);
            const end = at(dayKey, to, tz);
            if (end > now) continue; // never seed future time
            const project = projectIds[code];
            rows.push({
              organizationId: org.id,
              userId,
              projectId: project.id,
              entryDate: dayKey,
              startTime: start,
              endTime: end,
              durationSeconds: Math.round((end.getTime() - start.getTime()) / 1000),
              description: DESCRIPTIONS[descIdx++ % DESCRIPTIONS.length] ?? '',
              isBillable: project.billable,
              source: descIdx % 3 === 0 ? 'timer' : 'manual',
              weekStartDate: weekKey,
            });
          }
        }
        return rows;
      };

      const REJECTION = 'Missing project — Thursday afternoon has no project assigned';
      const sheets = [
        { user: SEED_USERS.employee1, week: twoWeeksAgoKey, status: 'submitted', start: '09:00' },
        { user: SEED_USERS.employee2, week: twoWeeksAgoKey, status: 'rejected', start: '08:30' },
        { user: SEED_USERS.employee1, week: lastWeekKey, status: 'approved', start: '09:00' },
        { user: SEED_USERS.employee2, week: lastWeekKey, status: 'submitted', start: '08:30' },
        { user: SEED_USERS.employee1, week: currentWeekKey, status: 'draft', start: '09:00' },
      ] as const;

      const fridayOf = (week: string) => weekdayKeys(week, tz)[4] ?? week;
      // Demo approval decisions are re-created on every run (history tab).
      await tx
        .delete(auditLogs)
        .where(
          and(
            eq(auditLogs.organizationId, org.id),
            eq(auditLogs.actorId, managerId),
            eq(auditLogs.targetType, 'timesheet'),
            sql`${auditLogs.metadata}->>'seed' = 'true'`,
          ),
        );
      const approvedAt = new Date(Math.min(at(currentWeekKey, '10:00', tz).getTime(), now.getTime()));

      let entryCount = 0;
      const sheetSummary: string[] = [];
      for (const s of sheets) {
        const entries = buildEntries(s.user.id, s.week, s.start);
        if (entries.length > 0) await tx.insert(timeEntries).values(entries);
        entryCount += entries.length;
        const totalSeconds = entries.reduce((sum, e) => sum + e.durationSeconds, 0);
        const submittedAt = at(fridayOf(s.week), '18:00', tz);
        const values = {
          organizationId: org.id,
          status: s.status,
          totalSeconds,
          submittedAt: s.status === 'draft' ? null : submittedAt,
          approvedBy: s.status === 'approved' ? managerId : null,
          approvedAt: s.status === 'approved' ? approvedAt : null,
          rejectionReason: s.status === 'rejected' ? REJECTION : null,
        };
        const [sheet] = await tx
          .insert(timesheets)
          .values({ userId: s.user.id, weekStartDate: s.week, ...values })
          .onConflictDoUpdate({
            target: [timesheets.userId, timesheets.weekStartDate],
            set: values,
          })
          .returning({ id: timesheets.id });
        if (sheet && (s.status === 'approved' || s.status === 'rejected')) {
          await tx.insert(auditLogs).values({
            organizationId: org.id,
            actorId: managerId,
            action: s.status === 'approved' ? 'timesheet.approve' : 'timesheet.reject',
            targetType: 'timesheet',
            targetId: sheet.id,
            metadata: {
              userId: s.user.id,
              weekStart: s.week,
              seed: true,
              ...(s.status === 'rejected' ? { reason: REJECTION, reasonCode: 'missing_project' } : {}),
            },
            createdAt: s.status === 'approved' ? approvedAt : new Date(submittedAt.getTime() + 3_600_000),
          });
        }
        sheetSummary.push(
          `${s.user.fullName} · week ${s.week} · ${s.status} · ${(totalSeconds / 3600).toFixed(1)}h`,
        );
      }

      // 5. Default activity categories + rules (rules only for categories without any)
      for (const c of DEFAULT_CATEGORIES) {
        await tx
          .insert(activityCategories)
          .values({
            organizationId: org.id,
            name: c.name,
            color: c.color,
            productivityType: c.productivityType,
            isDefault: true,
          })
          .onConflictDoNothing({
            target: [activityCategories.organizationId, activityCategories.name],
          });
      }
      const cats = await tx
        .select({ id: activityCategories.id, name: activityCategories.name })
        .from(activityCategories)
        .where(
          and(
            eq(activityCategories.organizationId, org.id),
            inArray(
              activityCategories.name,
              DEFAULT_CATEGORIES.map((c) => c.name),
            ),
          ),
        );
      let ruleCount = 0;
      for (const cat of cats) {
        const [{ n } = { n: 0 }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(categoryRules)
          .where(eq(categoryRules.categoryId, cat.id));
        if (n > 0) continue;
        const def = DEFAULT_CATEGORIES.find((c) => c.name === cat.name);
        if (!def) continue;
        await tx.insert(categoryRules).values(
          def.rules.map(([matchType, matchValue]) => ({
            organizationId: org.id,
            categoryId: cat.id,
            matchType,
            matchValue,
          })),
        );
        ruleCount += def.rules.length;
      }

      // 6. One holiday next month (15th)
      const holidayDate = format(addMonths(new Date(`${todayKey}T12:00:00`), 1), 'yyyy-MM-15');
      await tx
        .insert(holidays)
        .values({ organizationId: org.id, name: 'Company Foundation Day', date: holidayDate })
        .onConflictDoNothing({ target: [holidays.organizationId, holidays.date] });

      // 7. Attendance for the current week (Mon → today) + one manual away entry.
      //    Patterns: on time, late, half day, one computed absence (no row), and
      //    today = clocked in only. Re-run safe: rows are upserted per (user, date).
      const [orgSettings] = await tx
        .select()
        .from(schema.organizations)
        .where(eq(schema.organizations.id, org.id));
      if (!orgSettings) throw new Error('Organization row missing');
      type Shift = [string, string] | null; // null = no record (computed absent)
      const PATTERNS: Record<string, Shift[]> = {
        [SEED_USERS.admin.id]: [['08:55', '18:05'], ['08:50', '18:00'], ['09:00', '18:10'], ['08:58', '18:00'], ['09:02', '17:55']],
        [SEED_USERS.manager.id]: [['09:05', '18:10'], ['09:40', '18:30'], ['09:00', '18:00'], ['09:10', '18:05'], ['09:00', '17:30']],
        [SEED_USERS.employee1.id]: [['09:00', '17:45'], ['09:25', '18:00'], null, ['09:05', '18:00'], ['09:00', '18:00']],
        [SEED_USERS.employee2.id]: [['08:30', '17:30'], ['08:30', '17:30'], ['08:30', '12:00'], ['08:35', '17:30'], ['08:30', '17:30']],
      };
      const expected = expectedWorkSeconds(orgSettings);
      let attendanceCount = 0;
      for (const [userId, shifts] of Object.entries(PATTERNS)) {
        for (const [dayIdx, dayKey] of weekdayKeys(currentWeekKey, tz).entries()) {
          const shift = shifts[dayIdx];
          if (dayKey > todayKey || !shift) continue;
          const clockInAt = at(dayKey, shift[0], tz);
          if (clockInAt > now) continue;
          const inStatus = computeClockInStatus(clockInAt, dayKey, tz, orgSettings, {
            isWorkingDay: true,
            isHoliday: false,
          });
          const outAt = at(dayKey, shift[1], tz);
          const clockOutAt = dayKey < todayKey && outAt <= now ? outAt : null;
          const worked = clockOutAt ? computeWorkedSeconds(clockInAt, clockOutAt, dayKey, tz, orgSettings) : 0;
          const values = {
            organizationId: org.id,
            clockInAt,
            clockOutAt,
            lateMinutes: inStatus.lateMinutes,
            earlyMinutes: clockOutAt ? computeEarlyMinutes(clockOutAt, dayKey, tz, orgSettings, true) : 0,
            totalWorkedSeconds: worked,
            status: clockOutAt
              ? computeClockOutStatus(inStatus.status, worked, expected, { isWorkingDay: true, isHoliday: false })
              : inStatus.status,
            notes: null,
            correctedBy: null,
          };
          await tx
            .insert(attendanceRecords)
            .values({ userId, recordDate: dayKey, ...values })
            .onConflictDoUpdate({
              target: [attendanceRecords.userId, attendanceRecords.recordDate],
              set: values,
            });
          attendanceCount += 1;
        }
      }
      const awayDay = weekdayKeys(currentWeekKey, tz).filter((d) => d < todayKey).at(-1);
      if (awayDay) {
        await tx
          .delete(awayEntries)
          .where(and(eq(awayEntries.userId, SEED_USERS.employee1.id), eq(awayEntries.entryDate, awayDay)));
        await tx.insert(awayEntries).values({
          organizationId: org.id,
          userId: SEED_USERS.employee1.id,
          entryDate: awayDay,
          startTime: at(awayDay, '16:00', tz),
          endTime: at(awayDay, '16:30', tz),
          durationSeconds: 1800,
          reason: 'meeting',
          notes: 'Client call (seed)',
        });
      }

      // 8. Desktop agent: activity samples, 1 screenshot row (metadata only), dev API key.
      const activityUsers = [SEED_USERS.manager.id, SEED_USERS.employee1.id, SEED_USERS.employee2.id];
      const sampleDays: string[] = [];
      for (let back = 6; back >= 0; back -= 1) {
        const key = toDateKey(new Date(now.getTime() - back * 86_400_000), tz);
        const dow = at(key, '12:00', tz).getUTCDay();
        if (dow !== 0 && dow !== 6) sampleDays.push(key);
      }
      const firstDay = sampleDays[0] ?? todayKey;
      await tx
        .delete(activitySamples)
        .where(
          and(
            inArray(activitySamples.userId, activityUsers),
            gte(activitySamples.sampleAt, at(addDaysKey(firstDay, -7), '00:00', tz)),
          ),
        );
      const rules = await tx
        .select({
          categoryId: categoryRules.categoryId,
          matchType: categoryRules.matchType,
          matchValue: categoryRules.matchValue,
          createdAt: categoryRules.createdAt,
        })
        .from(categoryRules)
        .where(eq(categoryRules.organizationId, org.id));
      const assign = createCategoryMatcher(rules);

      const sampleRows: (typeof activitySamples.$inferInsert)[] = [];
      activityUsers.forEach((userId, ui) => {
        const rand = prng(1234 + ui * 97);
        for (const day of sampleDays) {
          for (const [startHm, endHm] of [
            ['09:30', '12:30'],
            ['13:30', '17:00'],
          ] as const) {
            let t = at(day, startHm, tz).getTime();
            const end = Math.min(at(day, endHm, tz).getTime(), now.getTime());
            while (t < end) {
              const [app, domain, title] = pickWeighted(ACTIVITY_PROFILE, rand());
              const minutes = 5 + Math.floor(rand() * 30);
              for (let m = 0; m < minutes && t < end; m += 1, t += 60_000) {
                const idle = rand() < 0.08;
                const idleSeconds = idle ? 45 + Math.floor(rand() * 16) : Math.floor(rand() * 8);
                sampleRows.push({
                  organizationId: org.id,
                  userId,
                  sampleAt: new Date(t),
                  activeApp: app,
                  activeDomain: domain,
                  activeWindowTitle: title,
                  isIdle: idle,
                  idleSeconds,
                  categoryId: assign({ app, domain, title }),
                });
              }
            }
          }
        }
      });
      for (let i = 0; i < sampleRows.length; i += 1000) {
        await tx.insert(activitySamples).values(sampleRows.slice(i, i + 1000)).onConflictDoNothing();
      }

      // One screenshot metadata row (no file uploaded → gallery shows "Image unavailable").
      const shotUser = SEED_USERS.employee1.id;
      await tx
        .delete(screenshots)
        .where(and(eq(screenshots.userId, shotUser), like(screenshots.storagePath, `%/${SEED_SCREENSHOT_FILE}`)));
      const shotDay = sampleDays.filter((d) => d < todayKey).at(-1) ?? firstDay;
      const capturedAt = at(shotDay, '11:00', tz);
      const [shotSample] = await tx
        .select({ id: activitySamples.id })
        .from(activitySamples)
        .where(and(eq(activitySamples.userId, shotUser), eq(activitySamples.sampleAt, capturedAt)))
        .limit(1);
      await tx.insert(screenshots).values({
        organizationId: org.id,
        userId: shotUser,
        capturedAt,
        storagePath: `${org.id}/${shotUser}/${shotDay}/${SEED_SCREENSHOT_FILE}`,
        width: 1920,
        height: 1080,
        fileSizeBytes: 184_320,
        activitySampleId: shotSample?.id ?? null,
      });

      // Dev agent API key for Ali Raza (rotated on every seed run; plaintext printed below).
      let agentKey: string | null = null;
      if (process.env.AGENT_API_KEY_SECRET) {
        await tx
          .delete(agentApiKeys)
          .where(and(eq(agentApiKeys.userId, shotUser), eq(agentApiKeys.deviceName, SEED_AGENT_DEVICE)));
        const generated = generateAgentKey();
        await tx.insert(agentApiKeys).values({
          organizationId: org.id,
          userId: shotUser,
          keyHash: generated.keyHash,
          keyPrefix: generated.keyPrefix,
          deviceName: SEED_AGENT_DEVICE,
        });
        agentKey = generated.key;
      }

      return {
        tz,
        realMembers,
        weeks: { twoWeeksAgoKey, lastWeekKey, currentWeekKey },
        sheetSummary,
        entryCount,
        categories: cats.length,
        ruleCount,
        holidayDate,
        attendanceCount,
        sampleCount: sampleRows.length,
        sampleDays,
        agentKey,
      };
    });

    console.log(`Timezone: ${summary.tz}`);
    console.log(
      `Real Clerk members synced: ${summary.realMembers.length ? summary.realMembers.join('; ') : 'none'}`,
    );
    console.log(
      'Demo users: Ayesha Khan (admin), Sara Ahmed (manager), Ali Raza + Hina Malik (employees → Sara)',
    );
    console.log('Projects: WEB Website Revamp (Sara lead, Ali, Hina) · INT Internal Tools (Sara lead, Ali)');
    console.log(
      `Weeks: ${summary.weeks.twoWeeksAgoKey}, last ${summary.weeks.lastWeekKey}, current ${summary.weeks.currentWeekKey}`,
    );
    for (const line of summary.sheetSummary) console.log(`Timesheet: ${line}`);
    console.log(`Time entries: ${summary.entryCount}`);
    console.log(`Activity categories: ${summary.categories} (new rules: ${summary.ruleCount})`);
    console.log(`Holiday: Company Foundation Day on ${summary.holidayDate}`);
    console.log(
      `Attendance (current week, Mon → today): ${summary.attendanceCount} records · today = clocked in only`,
    );
    console.log(
      `Activity samples: ${summary.sampleCount} (Sara, Ali, Hina · ${summary.sampleDays.join(', ')}) + 1 screenshot row (no file)`,
    );
    if (summary.agentKey) {
      console.log(`Dev agent API key (Ali Raza, shown once — re-seed to rotate): ${summary.agentKey}`);
    } else {
      console.log('Dev agent API key: skipped (AGENT_API_KEY_SECRET not set)');
    }
    console.log('Seed complete.');
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
