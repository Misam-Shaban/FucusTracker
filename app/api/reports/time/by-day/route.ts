import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getTimeByDay } from '@/lib/queries/reports-time.queries';
import { reportContext } from '@/lib/reports/route-context';
import { reportFiltersSchema } from '@/lib/validations/reports';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/reports/time/by-day?from&to&projects&users&billable&includeIdle */
export async function GET(req: NextRequest) {
  try {
    const { query, scope } = await reportContext(req, reportFiltersSchema);
    return NextResponse.json({ data: await getTimeByDay(scope, query) });
  } catch (error) {
    return errorResponse(error);
  }
}
