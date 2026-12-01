import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { listNotifications } from '@/lib/queries/notifications.queries';
import { notificationsQuerySchema } from '@/lib/validations/notification';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/notifications?page=&pageSize=&unreadOnly=true
 * The caller's own notifications, newest first (+ unread total).
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const q = notificationsQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
    return NextResponse.json({ data: await listNotifications(actor, q) });
  } catch (error) {
    return errorResponse(error);
  }
}
