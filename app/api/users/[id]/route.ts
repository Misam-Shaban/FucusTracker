import { NextResponse } from 'next/server';

import { errorResponse, ForbiddenError, NotFoundError } from '@/lib/errors';
import { canViewUser, getCurrentUser } from '@/lib/permissions';
import { getUserDetail } from '@/lib/queries/users.queries';
import { userIdSchema } from '@/lib/validations/user';
import type { UserDetail } from '@/types/team';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/users/:id (or `me`) — Self, Manager (direct reports), Admin (anyone in org). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await getCurrentUser();
    const id = params.id === 'me' ? actor.id : userIdSchema.parse(params.id);
    if (!(await canViewUser(actor, id))) {
      throw actor.role === 'admin' ? new NotFoundError('User not found') : new ForbiddenError();
    }

    const detail = await getUserDetail(actor.organizationId, id);
    if (!detail) throw new NotFoundError('User not found');

    const data: UserDetail = {
      ...detail,
      permissions: { canEditAdmin: actor.role === 'admin', canEditSelf: actor.id === id },
    };
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
