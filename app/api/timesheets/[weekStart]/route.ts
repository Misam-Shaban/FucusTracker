import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse, NotFoundError } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { getTimesheetSummary } from '@/lib/queries/timesheet.queries';
import { timesheetQuerySchema } from '@/lib/validations/timesheet';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/timesheets/:weekStart[?userId=] — weekly status, totals and the
 * viewer's permissions. `userId` (Manager: direct reports, Admin: anyone in org)
 * defaults to the caller. Users the caller can't see → 404.
 */
export async function GET(req: NextRequest, { params }: { params: { weekStart: string } }) {
  try {
    const actor = await getCurrentUser();
    const q = timesheetQuerySchema.parse({
      weekStart: params.weekStart,
      userId: req.nextUrl.searchParams.get('userId') ?? undefined,
    });
    const data = await getTimesheetSummary(actor, q.userId ?? actor.id, q.weekStart);
    if (!data) throw new NotFoundError('Timesheet not found');
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
