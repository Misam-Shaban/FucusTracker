import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { getAdminDashboard } from '@/lib/queries/dashboard.queries';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/dashboard/admin — org-wide snapshot, activity feed and warnings. Admin only. */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    return NextResponse.json({ data: await getAdminDashboard(actor) });
  } catch (error) {
    return errorResponse(error);
  }
}
