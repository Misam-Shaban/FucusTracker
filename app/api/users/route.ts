import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { listUsers } from '@/lib/queries/users.queries';
import { listUsersQuerySchema } from '@/lib/validations/user';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/users?status=active|inactive|all&q= — Admin: all users; Manager: direct reports. */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin', 'manager']);
    const params = req.nextUrl.searchParams;
    const filters = listUsersQuerySchema.parse({
      status: params.get('status') ?? undefined,
      q: params.get('q') ?? undefined,
    });
    return NextResponse.json({ data: await listUsers(actor, filters) });
  } catch (error) {
    return errorResponse(error);
  }
}
