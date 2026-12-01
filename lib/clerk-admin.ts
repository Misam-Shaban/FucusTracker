import 'server-only';

import { clerkClient } from '@clerk/nextjs/server';
import { isClerkAPIResponseError } from '@clerk/nextjs/errors';

import { toClerkOrgRole, type MembershipMetadata } from '@/lib/clerk-sync';
import type { Role } from '@/lib/db/schema';
import { ConflictError } from '@/lib/errors';

/**
 * App → Clerk writes (invite, ban/unban, role + name sync).
 * DB `users.role` is the source of truth; Clerk org roles are display-only.
 */

/** Demo users created by `pnpm db:seed` have no Clerk account. */
export function isSeedUserId(userId: string): boolean {
  return userId.startsWith('user_seed_');
}

const CONFLICT_CODES = new Set([
  'duplicate_record',
  'already_a_member_in_organization',
  'organization_invitation_already_exists',
  'form_identifier_exists',
]);

function clerkErrorCodes(error: unknown): string[] {
  return isClerkAPIResponseError(error) ? error.errors.map((e) => e.code) : [];
}

function isConflict(error: unknown): boolean {
  if (!isClerkAPIResponseError(error)) return false;
  return error.status === 409 || clerkErrorCodes(error).some((c) => CONFLICT_CODES.has(c));
}

/** Clerk rejects org roles that aren't defined on the instance (e.g. custom `org:manager`). */
function isUnknownRole(error: unknown): boolean {
  if (!isClerkAPIResponseError(error)) return false;
  return error.errors.some(
    (e) =>
      e.code === 'resource_not_found' ||
      (e.code === 'form_param_value_invalid' && e.meta?.paramName === 'role'),
  );
}

/**
 * Create a Clerk Organization invitation. The app role and profile fields go in
 * `publicMetadata`, which Clerk copies onto the membership — the webhook
 * (`organizationMembership.created`) reads them to insert the `users` row.
 *
 * The Clerk org role is `org:<role>`; if the instance doesn't define that
 * custom role, falls back to `org:member` (the DB role still comes from metadata).
 */
export async function createOrgInvitation(args: {
  organizationId: string;
  inviterUserId: string;
  email: string;
  role: Role;
  metadata: MembershipMetadata & { fullName?: string };
}): Promise<{ invitationId: string }> {
  const client = await clerkClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');
  const base = {
    organizationId: args.organizationId,
    emailAddress: args.email,
    inviterUserId: args.inviterUserId,
    publicMetadata: { ...args.metadata, role: args.role },
    ...(appUrl ? { redirectUrl: `${appUrl}/sign-up` } : {}),
  };

  try {
    const inv = await client.organizations
      .createOrganizationInvitation({ ...base, role: toClerkOrgRole(args.role) })
      .catch(async (error: unknown) => {
        if (args.role === 'admin' || !isUnknownRole(error)) throw error;
        return client.organizations.createOrganizationInvitation({ ...base, role: 'org:member' });
      });
    return { invitationId: inv.id };
  } catch (error) {
    if (isConflict(error)) throw new ConflictError('This email is already invited or a member');
    throw error;
  }
}

/** Block sign-in (deactivation). No-op for seed users. */
export async function banClerkUser(userId: string): Promise<void> {
  if (isSeedUserId(userId)) return;
  const client = await clerkClient();
  await client.users.banUser(userId);
}

/** Restore sign-in (reactivation). No-op for seed users. */
export async function unbanClerkUser(userId: string): Promise<void> {
  if (isSeedUserId(userId)) return;
  const client = await clerkClient();
  await client.users.unbanUser(userId);
}

/** Best-effort: mirror the app role onto the Clerk membership (display only). */
export async function syncClerkOrgRole(
  organizationId: string,
  userId: string,
  role: Role,
): Promise<void> {
  if (isSeedUserId(userId)) return;
  try {
    const client = await clerkClient();
    await client.organizations.updateOrganizationMembership({
      organizationId,
      userId,
      role: toClerkOrgRole(role),
    });
  } catch (error) {
    console.warn('[clerk-admin] org role sync skipped', userId, role, clerkErrorCodes(error));
  }
}

/**
 * Best-effort: push a self-edited name to Clerk so the next `user.updated`
 * webhook doesn't overwrite it with the old one.
 */
export async function syncClerkName(userId: string, fullName: string): Promise<void> {
  if (isSeedUserId(userId)) return;
  const [firstName = '', ...rest] = fullName.trim().split(/\s+/);
  try {
    const client = await clerkClient();
    await client.users.updateUser(userId, { firstName, lastName: rest.join(' ') });
  } catch (error) {
    console.warn('[clerk-admin] name sync skipped', userId, clerkErrorCodes(error));
  }
}
