import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { getActiveTimer } from '@/lib/queries/timesheet.queries';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/timer/active — the caller's running timer, or `data: null`. */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    return NextResponse.json({ data: await getActiveTimer(actor) });
  } catch (error) {
    return errorResponse(error);
  }
}
