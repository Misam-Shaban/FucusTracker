import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getActivitiesSummary } from '@/lib/queries/reports-activities.queries';
import { reportContext } from '@/lib/reports/route-context';
import { activitiesFiltersSchema } from '@/lib/validations/activities';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/reports/activities/summary?from&to&users */
export async function GET(req: NextRequest) {
  try {
    const { query, scope, timeZone } = await reportContext(req, activitiesFiltersSchema);
    return NextResponse.json({ data: await getActivitiesSummary(scope, { ...query, timeZone }) });
  } catch (error) {
    return errorResponse(error);
  }
}
