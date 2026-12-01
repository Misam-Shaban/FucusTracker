import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { listApprovalQueue } from '@/lib/queries/timesheet-approvals.queries';
import { approvalsQuerySchema } from '@/lib/validations/timesheet';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/team/timesheet-approvals?status&weekStart&userId&page (Manager/Admin).
 * Manager → direct reports; Admin → whole org. 20 per page.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin', 'manager']);
    const sp = req.nextUrl.searchParams;
    const q = approvalsQuerySchema.parse({
      status: sp.get('status') ?? undefined,
      weekStart: sp.get('weekStart') || undefined,
      userId: sp.get('userId') || undefined,
      page: sp.get('page') ?? undefined,
    });
    return NextResponse.json({ data: await listApprovalQueue(actor, q) });
  } catch (error) {
    return errorResponse(error);
  }
}
