import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCategoriesReport } from '@/lib/queries/reports-activities.queries';
import { reportContext } from '@/lib/reports/route-context';
import { activitiesFiltersSchema } from '@/lib/validations/activities';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/reports/activities/categories?from&to&users */
export async function GET(req: NextRequest) {
  try {
    const { query, scope, timeZone } = await reportContext(req, activitiesFiltersSchema);
    return NextResponse.json({ data: await getCategoriesReport(scope, { ...query, timeZone }) });
  } catch (error) {
    return errorResponse(error);
  }
}
