import { NextResponse } from 'next/server';

import { errorResponse, NotFoundError } from '@/lib/errors';
import { markNotificationReadFor } from '@/lib/notifications';
import { getCurrentUser } from '@/lib/permissions';
import { markNotificationReadSchema } from '@/lib/validations/notification';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * PATCH /api/notifications/:id/read — mark one of the caller's notifications read.
 * Idempotent: an already-read notification still returns 200. Another user's
 * (or a malformed) id → 404.
 */
export async function PATCH(_req: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await getCurrentUser();
    const parsed = markNotificationReadSchema.safeParse({ id: params.id });
    if (!parsed.success) throw new NotFoundError('Notification not found');
    const data = await markNotificationReadFor(actor, parsed.data.id);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
