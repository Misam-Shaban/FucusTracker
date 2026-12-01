import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getSitesApps } from '@/lib/queries/reports-activities.queries';
import { reportContext } from '@/lib/reports/route-context';
import { sitesAppsQuerySchema } from '@/lib/validations/activities';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/reports/activities/sites-apps?from&to&users&category&kind=apps|sites|both */
export async function GET(req: NextRequest) {
  try {
    const { query, scope, timeZone } = await reportContext(req, sitesAppsQuerySchema);
    return NextResponse.json({
      data: await getSitesApps(scope, { ...query, timeZone }, { kind: query.kind, category: query.category }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
