import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getTimeDetails } from '@/lib/queries/reports-time.queries';
import { reportContext } from '@/lib/reports/route-context';
import { detailsQuerySchema } from '@/lib/validations/reports';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/reports/time/details?from&to&projects&users&billable&includeIdle&search&page&sort&dir */
export async function GET(req: NextRequest) {
  try {
    const { query, scope } = await reportContext(req, detailsQuerySchema);
    return NextResponse.json({ data: await getTimeDetails(scope, query, query) });
  } catch (error) {
    return errorResponse(error);
  }
}
