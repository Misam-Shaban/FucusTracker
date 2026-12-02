import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { markAllNotificationsReadFor } from '@/lib/notifications';
import { getCurrentUser } from '@/lib/permissions';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** POST /api/notifications/mark-all-read — mark all of the caller's notifications read. */
export async function POST() {
  try {
    const actor = await getCurrentUser();
    const data = await markAllNotificationsReadFor(actor);
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
