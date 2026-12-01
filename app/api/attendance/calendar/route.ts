import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { getAttendanceCalendar, resolveViewableUser } from '@/lib/queries/attendance.queries';
import { calendarQuerySchema } from '@/lib/validations/attendance';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/attendance/calendar?month=YYYY-MM&userId=
 * Employee → self only; Manager → self + direct reports; Admin → anyone in org.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const sp = req.nextUrl.searchParams;
    const q = calendarQuerySchema.parse({
      month: sp.get('month') ?? undefined,
      userId: sp.get('userId') || undefined,
    });
    const target = await resolveViewableUser(actor, q.userId);
    return NextResponse.json({ data: await getAttendanceCalendar(actor, target, q.month) });
  } catch (error) {
    return errorResponse(error);
  }
}
