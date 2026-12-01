import { NextResponse, type NextRequest } from 'next/server';

import { createHoliday } from '@/lib/actions/attendance.actions';
import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { listHolidaysForYear } from '@/lib/queries/attendance.queries';
import { holidaysQuerySchema } from '@/lib/validations/attendance';
import { todayDateKey } from '@/lib/week';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

const STATUS_BY_CODE: Record<string, number> = {
  VALIDATION: 400,
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
};

/** GET /api/attendance/holidays?year= — all roles. Default: the caller's current year. */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const { year } = holidaysQuerySchema.parse({
      year: req.nextUrl.searchParams.get('year') || undefined,
    });
    const y = year ?? Number(todayDateKey(actor.timezone).slice(0, 4));
    return NextResponse.json({ data: await listHolidaysForYear(actor.organizationId, y) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST /api/attendance/holidays — Admin. Body: { name, date, isRecurringYearly? }. */
export async function POST(req: NextRequest) {
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  // Same code path as the UI (Server Action): auth, Zod, admin check, insert.
  const result = await createHoliday(body as Parameters<typeof createHoliday>[0]);
  if (result.success) return NextResponse.json({ data: result.data }, { status: 201 });
  return NextResponse.json(
    result.details === undefined
      ? { error: result.error }
      : { error: result.error, details: result.details },
    { status: STATUS_BY_CODE[result.code ?? ''] ?? 500 },
  );
}
