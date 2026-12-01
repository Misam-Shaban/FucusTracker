import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { getManagerDashboard } from '@/lib/queries/dashboard.queries';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/dashboard/manager — team widgets. Manager → direct reports; Admin → whole org. */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['manager', 'admin']);
    return NextResponse.json({ data: await getManagerDashboard(actor) });
  } catch (error) {
    return errorResponse(error);
  }
}
