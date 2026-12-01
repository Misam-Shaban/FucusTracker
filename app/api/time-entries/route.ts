import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse, NotFoundError } from '@/lib/errors';
import { canViewUser, getCurrentUser } from '@/lib/permissions';
import { listOwnTimeEntries } from '@/lib/queries/timesheet.queries';
import { listTimeEntriesQuerySchema } from '@/lib/validations/time-entry';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/time-entries?weekStart=YYYY-MM-DD | ?date=YYYY-MM-DD [&userId=]
 * Defaults to the caller's own entries. `userId`: Manager → direct reports,
 * Admin → anyone in the org (read-only review); others → 404.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const sp = req.nextUrl.searchParams;
    const q = listTimeEntriesQuerySchema.parse({
      weekStart: sp.get('weekStart') ?? undefined,
      date: sp.get('date') ?? undefined,
      userId: sp.get('userId') || undefined,
    });
    const userId = q.userId ?? actor.id;
    if (!(await canViewUser(actor, userId))) throw new NotFoundError('User not found');
    const filter = q.weekStart ? { weekStart: q.weekStart } : { date: q.date! };
    return NextResponse.json({ data: await listOwnTimeEntries(actor, filter, userId) });
  } catch (error) {
    return errorResponse(error);
  }
}
