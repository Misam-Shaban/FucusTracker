import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getTimeSummary } from '@/lib/queries/reports-time.queries';
import { reportContext } from '@/lib/reports/route-context';
import { summaryQuerySchema } from '@/lib/validations/reports';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/reports/time/summary?from&to&groupBy&projects&users&billable&includeIdle */
export async function GET(req: NextRequest) {
  try {
    const { query, scope } = await reportContext(req, summaryQuerySchema);
    return NextResponse.json({ data: await getTimeSummary(scope, query, query.groupBy) });
  } catch (error) {
    return errorResponse(error);
  }
}
