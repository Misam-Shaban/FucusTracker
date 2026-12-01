import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { getTodayAttendance } from '@/lib/queries/attendance.queries';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/attendance/today — the caller's record, status and summary for their local today. */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    return NextResponse.json({ data: await getTodayAttendance(actor) });
  } catch (error) {
    return errorResponse(error);
  }
}
