import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { listAway, resolveViewableUser } from '@/lib/queries/attendance.queries';
import { awayQuerySchema } from '@/lib/validations/attendance';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/attendance/away?date=YYYY-MM-DD&userId=   (or ?from=&to=, max 62 days)
 * Manual away entries + auto-idle time entries, combined. Role-scoped like the calendar.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const sp = req.nextUrl.searchParams;
    const q = awayQuerySchema.parse({
      date: sp.get('date') || undefined,
      from: sp.get('from') || undefined,
      to: sp.get('to') || undefined,
      userId: sp.get('userId') || undefined,
    });
    const target = await resolveViewableUser(actor, q.userId);
    const from = q.date ?? q.from!;
    const to = q.date ?? q.to!;
    return NextResponse.json({ data: await listAway(actor, target, from, to) });
  } catch (error) {
    return errorResponse(error);
  }
}
