import { NextResponse, type NextRequest } from 'next/server';

import { finalizeAttendanceDay } from '@/lib/attendance-finalize';
import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { finalizeDaySchema } from '@/lib/validations/attendance';

// Mutating, auth-scoped: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * POST /api/attendance/finalize-day?date=YYYY-MM-DD — Admin (v1 manual trigger).
 * Marks absences and auto clock-outs for the caller's org; `date` defaults to
 * yesterday in the org timezone. Idempotent, so it is safe to re-run or to
 * schedule as a cron later (v2: add a CRON_SECRET-authenticated caller).
 */
export async function POST(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    const { date } = finalizeDaySchema.parse({
      date: req.nextUrl.searchParams.get('date') || undefined,
    });
    return NextResponse.json({ data: await finalizeAttendanceDay(actor.organizationId, date) });
  } catch (error) {
    return errorResponse(error);
  }
}
