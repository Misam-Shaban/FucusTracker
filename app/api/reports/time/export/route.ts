import { type NextRequest } from 'next/server';

import { BadRequestError, errorResponse } from '@/lib/errors';
import { countTimeEntries, listTimeEntriesForExport } from '@/lib/queries/reports-time.queries';
import { buildTimeCsv } from '@/lib/reports/csv';
import { reportContext } from '@/lib/reports/route-context';
import { exportQuerySchema, MAX_EXPORT_ROWS } from '@/lib/validations/reports';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/reports/time/export?from&to&projects&users&billable&includeIdle&search&format=csv
 * Same filters as Details. Max 10,000 rows → otherwise 400 "Narrow your range".
 * Start/End are formatted in X-User-Timezone (fallback: profile timezone).
 */
export async function GET(req: NextRequest) {
  try {
    const { query, scope, timeZone } = await reportContext(req, exportQuerySchema);
    const count = await countTimeEntries(scope, query);
    if (count > MAX_EXPORT_ROWS) {
      throw new BadRequestError(
        `${count.toLocaleString('en-US')} entries match — CSV export is limited to ${MAX_EXPORT_ROWS.toLocaleString('en-US')}. Narrow your range or use filters.`,
      );
    }
    const rows = await listTimeEntriesForExport(scope, query, MAX_EXPORT_ROWS);
    // BOM so Excel opens UTF-8 names/descriptions correctly.
    const body = `﻿${buildTimeCsv(rows, timeZone)}`;
    return new Response(body, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="time-report_${query.from}_${query.to}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
