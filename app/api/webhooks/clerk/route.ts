import { clerkClient, type WebhookEvent } from '@clerk/nextjs/server';
import { and, eq, or } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { Webhook } from 'svix';

import {
  clerkUserJsonToInfo,
  clerkUserToInfo,
  deactivateUser,
  parseMembershipMetadata,
  syncUserProfile,
  upsertMember,
} from '@/lib/clerk-sync';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { createNotifications } from '@/lib/notifications';

/**
 * Clerk → DB user mirror (modules/team-users.md §11).
 * Public route (see middleware.ts); authenticity is proven by the Svix signature.
 * Handlers are idempotent — Svix retries on any non-2xx response.
 */
export async function POST(req: Request) {
  const secret = process.env.CLERK_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[clerk-webhook] CLERK_WEBHOOK_SECRET is not set');
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 });
  }

  const svixId = req.headers.get('svix-id');
  const svixTimestamp = req.headers.get('svix-timestamp');
  const svixSignature = req.headers.get('svix-signature');
  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: 'Missing Svix headers' }, { status: 400 });
  }

  const payload = await req.text();
  let event: WebhookEvent;
  try {
    // svix v2 `verify` throws on a bad signature / stale timestamp.
    new Webhook(secret).verify(payload, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    });
    // Signature verified → payload is Clerk's documented WebhookEvent shape.
    const parsed: unknown = JSON.parse(payload);
    event = parsed as WebhookEvent;
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  try {
    await handleEvent(event);
  } catch (error) {
    console.error(`[clerk-webhook] ${event.type} failed`, error);
    return NextResponse.json({ error: 'Handler failed' }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

async function handleEvent(event: WebhookEvent): Promise<void> {
  switch (event.type) {
    case 'organizationMembership.created': {
      const { organization, public_user_data, role, public_metadata } = event.data;
      const client = await clerkClient();
      const clerkUser = await client.users.getUser(public_user_data.user_id);
      const user = clerkUserToInfo(clerkUser);
      const org = { id: organization.id, name: organization.name, slug: organization.slug };

      await db.transaction(async (tx) => {
        const result = await upsertMember(tx, {
          org,
          user,
          clerkRole: role,
          metadata: parseMembershipMetadata(public_metadata),
        });
        if (!result.joined) return;

        // Recipients: every admin + the new member's manager (if assigned).
        const [joined] = await tx
          .select({ managerId: users.managerId })
          .from(users)
          .where(eq(users.id, user.id))
          .limit(1);
        const recipients = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.organizationId, org.id),
              eq(users.isActive, true),
              joined?.managerId
                ? or(eq(users.role, 'admin'), eq(users.id, joined.managerId))
                : eq(users.role, 'admin'),
            ),
          );
        const name = user.fullName ?? user.email;
        await createNotifications(
          {
            organizationId: org.id,
            actorId: user.id,
            type: 'user_joined',
            title: `${name} joined`,
            body: `${name} joined ${org.name} as ${result.role}.`,
            link: `/team/users/${user.id}`,
            metadata: { userId: user.id, role: result.role },
          },
          recipients.map((r) => r.id),
          tx,
        );
      });
      return;
    }

    case 'organizationMembership.deleted': {
      const { organization, public_user_data } = event.data;
      await deactivateUser(db, public_user_data.user_id, organization.id);
      return;
    }

    case 'user.created':
      // No org yet — the row is created on organizationMembership.created.
      return;

    case 'user.updated':
      await syncUserProfile(db, clerkUserJsonToInfo(event.data));
      return;

    case 'user.deleted':
      if (event.data.id) await deactivateUser(db, event.data.id);
      return;

    default:
      return;
  }
}
