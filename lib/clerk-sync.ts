import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import { AVATAR_PUBLIC_URL_FRAGMENT } from '@/lib/avatar';
import type { DbExecutor } from '@/lib/db';
import { organizations, ROLES, users, type Role } from '@/lib/db/schema';

/**
 * Clerk → DB mirror logic, shared by the Clerk webhook and the seed backfill.
 * Takes an executor instead of importing the server-only `db` client.
 * The DB `users.role` is the source of truth once a row exists.
 */

export type ClerkOrgInfo = { id: string; name: string; slug: string | null };

export type ClerkUserInfo = {
  id: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
};

/** Invitation public metadata (copied by Clerk onto the membership). */
export const membershipMetadataSchema = z.object({
  role: z.enum(ROLES).optional(),
  /** Name typed by the inviter; used only if the Clerk profile has no name. */
  fullName: z.string().min(1).max(80).optional(),
  managerId: z.string().min(1).optional(),
  department: z.string().max(50).optional(),
  designation: z.string().max(50).optional(),
  weeklyCapacityHours: z.number().int().min(1).max(80).optional(),
});
export type MembershipMetadata = z.infer<typeof membershipMetadataSchema>;

export function parseMembershipMetadata(value: unknown): MembershipMetadata {
  const parsed = membershipMetadataSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : {};
}

/** Clerk org role key → app role. Unknown roles default to employee. */
export function mapClerkOrgRole(clerkRole: string | null | undefined): Role {
  switch (clerkRole) {
    case 'org:admin':
      return 'admin';
    case 'org:manager':
      return 'manager';
    default:
      return 'employee';
  }
}

/** App role → Clerk org role key (for app → Clerk sync on role change). */
export function toClerkOrgRole(role: Role): string {
  return `org:${role}`;
}

function joinName(first: string | null | undefined, last: string | null | undefined) {
  const name = [first, last].filter(Boolean).join(' ').trim();
  return name || null;
}

/** From a Clerk Backend SDK `User` object. */
export function clerkUserToInfo(u: {
  id: string;
  primaryEmailAddressId: string | null;
  emailAddresses: ReadonlyArray<{ id: string; emailAddress: string }>;
  firstName: string | null;
  lastName: string | null;
  imageUrl: string;
}): ClerkUserInfo {
  const primary =
    u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId) ?? u.emailAddresses[0];
  return {
    id: u.id,
    email: primary?.emailAddress ?? '',
    fullName: joinName(u.firstName, u.lastName),
    avatarUrl: u.imageUrl || null,
  };
}

/** From a webhook `UserJSON` payload (snake_case). */
export function clerkUserJsonToInfo(u: {
  id: string;
  primary_email_address_id: string | null;
  email_addresses: ReadonlyArray<{ id: string; email_address: string }>;
  first_name: string | null;
  last_name: string | null;
  image_url: string;
}): ClerkUserInfo {
  return clerkUserToInfo({
    id: u.id,
    primaryEmailAddressId: u.primary_email_address_id,
    emailAddresses: u.email_addresses.map((e) => ({ id: e.id, emailAddress: e.email_address })),
    firstName: u.first_name,
    lastName: u.last_name,
    imageUrl: u.image_url,
  });
}

/** Insert the org cache row or refresh its name/slug. Returns org defaults. */
export async function upsertOrganization(ex: DbExecutor, org: ClerkOrgInfo) {
  const [row] = await ex
    .insert(organizations)
    .values({ id: org.id, name: org.name, slug: org.slug })
    .onConflictDoUpdate({
      target: organizations.id,
      set: { name: org.name, slug: org.slug },
    })
    .returning({
      timezone: organizations.timezone,
      defaultWeeklyCapacityHours: organizations.defaultWeeklyCapacityHours,
      defaultWorkingDays: organizations.defaultWorkingDays,
    });
  if (!row) throw new Error(`Failed to upsert organization ${org.id}`);
  return row;
}

/**
 * Clerk's image URL, unless the user uploaded their own avatar to our Storage
 * bucket (Settings → Profile) — that one wins over Clerk sync.
 */
function clerkAvatar(clerkUrl: string | null) {
  return sql`CASE WHEN ${users.avatarUrl} LIKE ${`%${AVATAR_PUBLIC_URL_FRAGMENT}%`} THEN ${users.avatarUrl} ELSE ${clerkUrl} END`;
}

/** Returns managerId only if it is an active manager/admin in the same org. */
async function resolveManagerId(
  ex: DbExecutor,
  organizationId: string,
  managerId: string | undefined,
  userId: string,
): Promise<string | null> {
  if (!managerId || managerId === userId) return null;
  const [mgr] = await ex
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, managerId),
        eq(users.organizationId, organizationId),
        eq(users.isActive, true),
        inArray(users.role, ['manager', 'admin']),
      ),
    )
    .limit(1);
  return mgr?.id ?? null;
}

export type UpsertMemberResult = {
  /** true if the row was inserted, or re-activated / moved into this org. */
  joined: boolean;
  role: Role;
};

/**
 * Handle an organization membership (webhook `organizationMembership.created`
 * or seed backfill).
 * - New user / inactive / other org → full insert-or-reset from invitation metadata.
 * - Already active in this org → only refresh email/name/avatar (keeps DB role).
 */
export async function upsertMember(
  ex: DbExecutor,
  args: {
    org: ClerkOrgInfo;
    user: ClerkUserInfo;
    clerkRole: string | null | undefined;
    metadata?: MembershipMetadata;
  },
): Promise<UpsertMemberResult> {
  const { org, user } = args;
  const metadata = args.metadata ?? {};
  const orgDefaults = await upsertOrganization(ex, org);

  const [existing] = await ex
    .select({ organizationId: users.organizationId, isActive: users.isActive, role: users.role })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  if (existing && existing.isActive && existing.organizationId === org.id) {
    await ex
      .update(users)
      .set({ email: user.email, fullName: user.fullName, avatarUrl: clerkAvatar(user.avatarUrl) })
      .where(eq(users.id, user.id));
    return { joined: false, role: existing.role };
  }

  const role = metadata.role ?? mapClerkOrgRole(args.clerkRole);
  const managerId = await resolveManagerId(ex, org.id, metadata.managerId, user.id);
  const values = {
    organizationId: org.id,
    email: user.email,
    fullName: user.fullName ?? metadata.fullName ?? null,
    avatarUrl: user.avatarUrl,
    role,
    managerId,
    department: metadata.department ?? null,
    designation: metadata.designation ?? null,
    timezone: orgDefaults.timezone,
    weeklyCapacityHours: metadata.weeklyCapacityHours ?? orgDefaults.defaultWeeklyCapacityHours,
    workingDays: orgDefaults.defaultWorkingDays,
    isActive: true,
    joinedAt: new Date(),
  };

  await ex
    .insert(users)
    .values({ id: user.id, ...values })
    .onConflictDoUpdate({ target: users.id, set: values });

  return { joined: true, role };
}

/** Refresh profile fields from Clerk (`user.updated`). No-op if no row. */
export async function syncUserProfile(ex: DbExecutor, user: ClerkUserInfo): Promise<void> {
  await ex
    .update(users)
    .set({ email: user.email, fullName: user.fullName, avatarUrl: clerkAvatar(user.avatarUrl) })
    .where(eq(users.id, user.id));
}

/** Soft-delete. Pass organizationId to scope to one org (membership deleted). */
export async function deactivateUser(
  ex: DbExecutor,
  userId: string,
  organizationId?: string,
): Promise<void> {
  const where = organizationId
    ? and(eq(users.id, userId), eq(users.organizationId, organizationId))
    : eq(users.id, userId);
  await ex.update(users).set({ isActive: false }).where(where);
}
