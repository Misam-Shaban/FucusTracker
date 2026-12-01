import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { listOwnTimeEntries } from '@/lib/queries/timesheet.queries';
import { listTimeEntriesQuerySchema } from '@/lib/validations/time-entry';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/time-entries?weekStart=YYYY-MM-DD | ?date=YYYY-MM-DD — the caller's own entries. */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const sp = req.nextUrl.searchParams;
    const q = listTimeEntriesQuerySchema.parse({
      weekStart: sp.get('weekStart') ?? undefined,
      date: sp.get('date') ?? undefined,
    });
    const filter = q.weekStart ? { weekStart: q.weekStart } : { date: q.date! };
    return NextResponse.json({ data: await listOwnTimeEntries(actor, filter) });
  } catch (error) {
    return errorResponse(error);
  }
}
