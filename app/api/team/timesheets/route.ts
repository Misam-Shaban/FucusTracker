import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { listTeamTimesheets } from '@/lib/queries/timesheet.queries';
import { weekStartSchema } from '@/lib/validations/timesheet';
import { getWeekStartDateKey } from '@/lib/week';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/team/timesheets?weekStart=YYYY-MM-DD (Manager/Admin).
 * Manager → direct reports; Admin → all active users. Defaults to the current week.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin', 'manager']);
    const weekStart = weekStartSchema.parse(
      req.nextUrl.searchParams.get('weekStart') ?? getWeekStartDateKey(new Date(), actor.timezone),
    );
    return NextResponse.json({ data: await listTeamTimesheets(actor, weekStart) });
  } catch (error) {
    return errorResponse(error);
  }
}
