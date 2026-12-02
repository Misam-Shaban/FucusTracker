import { createClerkClient } from '@clerk/backend';

import { requireEnv } from './env';

/**
 * Clerk Backend API helpers for tests that create real (dev-instance)
 * invitations. Every invited address starts with INVITE_PREFIX and uses the
 * `+clerk_test` suffix, so no real mailbox is involved, and tests revoke them.
 */
export const INVITE_PREFIX = 'focustracker-e2e-invite';

const clerkApi = createClerkClient({ secretKey: requireEnv('CLERK_SECRET_KEY') });

export const inviteEmail = (tag: string) =>
  `${INVITE_PREFIX}-${tag}-${Date.now().toString(36)}+clerk_test@example.com`;

export async function findPendingInvitation(orgId: string, email: string) {
  const { data } = await clerkApi.organizations.getOrganizationInvitationList({
    organizationId: orgId,
    status: ['pending'],
    limit: 100,
  });
  return data.find((i) => i.emailAddress.toLowerCase() === email.toLowerCase()) ?? null;
}

/** Revoke every pending e2e invitation (safe to call repeatedly). */
export async function revokeE2EInvitations(orgId: string, requestingUserId: string): Promise<void> {
  const { data } = await clerkApi.organizations.getOrganizationInvitationList({
    organizationId: orgId,
    status: ['pending'],
    limit: 100,
  });
  for (const inv of data.filter((i) => i.emailAddress.startsWith(INVITE_PREFIX))) {
    await clerkApi.organizations.revokeOrganizationInvitation({
      organizationId: orgId,
      invitationId: inv.id,
      requestingUserId,
    });
  }
}

/**
 * Free seats in the Clerk org (members + pending invitations count against the
 * plan's maxAllowedMemberships; 0 means unlimited → Infinity).
 */
export async function freeOrgSeats(orgId: string): Promise<number> {
  const org = await clerkApi.organizations.getOrganization({ organizationId: orgId, includeMembersCount: true });
  if (!org.maxAllowedMemberships) return Infinity;
  const { totalCount: pending } = await clerkApi.organizations.getOrganizationInvitationList({
    organizationId: orgId,
    status: ['pending'],
    limit: 1,
  });
  return org.maxAllowedMemberships - (org.membersCount ?? 0) - pending;
}

export const QUOTA_MESSAGE = 'Your organization has reached its member limit';
