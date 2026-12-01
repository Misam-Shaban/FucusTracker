import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { countUnreadNotifications } from '@/lib/queries/notifications.queries';
import type { NotificationCount } from '@/types/notifications';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/notifications/count — the caller's unread count (bell badge). */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    const data: NotificationCount = { unread: await countUnreadNotifications(actor) };
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
