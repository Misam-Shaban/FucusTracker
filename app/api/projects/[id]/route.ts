import { NextResponse } from 'next/server';

import { errorResponse, NotFoundError } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { getProjectDetail } from '@/lib/queries/projects.queries';
import { projectIdSchema } from '@/lib/validations/project';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/projects/:id — project + members + stats + recent entries.
 * Employees get 404 for projects they're not a member of (no existence leak).
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await getCurrentUser();
    const parsed = projectIdSchema.safeParse(params.id);
    if (!parsed.success) throw new NotFoundError('Project not found');
    const data = await getProjectDetail(actor, parsed.data);
    if (!data) throw new NotFoundError('Project not found');
    return NextResponse.json({ data });
  } catch (error) {
    return errorResponse(error);
  }
}
