import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { getEmployeeDashboard } from '@/lib/queries/dashboard.queries';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/dashboard/employee — the caller's personal widgets (any role). */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    return NextResponse.json({ data: await getEmployeeDashboard(actor) });
  } catch (error) {
    return errorResponse(error);
  }
}
