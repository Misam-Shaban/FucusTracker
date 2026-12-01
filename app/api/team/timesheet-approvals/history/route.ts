import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { listApprovalHistory } from '@/lib/queries/timesheet-approvals.queries';
import { approvalHistoryQuerySchema } from '@/lib/validations/timesheet';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/** GET /api/team/timesheet-approvals/history?page — past approve/reject/unlock decisions. */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin', 'manager']);
    const { page } = approvalHistoryQuerySchema.parse({
      page: req.nextUrl.searchParams.get('page') ?? undefined,
    });
    return NextResponse.json({ data: await listApprovalHistory(actor, page) });
  } catch (error) {
    return errorResponse(error);
  }
}
