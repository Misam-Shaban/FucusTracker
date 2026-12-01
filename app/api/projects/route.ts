import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { listProjects } from '@/lib/queries/projects.queries';
import { listProjectsQuerySchema } from '@/lib/validations/project';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/projects?status=active|archived|completed|all — Admin/Manager: all; Employee: assigned. */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const filters = listProjectsQuerySchema.parse({
      status: req.nextUrl.searchParams.get('status') ?? undefined,
    });
    return NextResponse.json({ data: await listProjects(actor, filters) });
  } catch (error) {
    return errorResponse(error);
  }
}
