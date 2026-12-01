import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { listScreenshots } from '@/lib/queries/reports-activities.queries';
import { reportContext } from '@/lib/reports/route-context';
import { screenshotsQuerySchema } from '@/lib/validations/activities';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/reports/activities/screenshots?from&to&users&page — 48/page, newest first, with 1h signed URLs. */
export async function GET(req: NextRequest) {
  try {
    const { query, scope, timeZone } = await reportContext(req, screenshotsQuerySchema);
    return NextResponse.json({ data: await listScreenshots(scope, { ...query, timeZone }, query.page) });
  } catch (error) {
    return errorResponse(error);
  }
}
