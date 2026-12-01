import { NextResponse, type NextRequest } from 'next/server';

import { bulkApproveTimesheets } from '@/lib/actions/timesheet.actions';
import { BadRequestError, errorResponse } from '@/lib/errors';

// Mutating, auth-scoped: never cache.
export const dynamic = 'force-dynamic';

const STATUS_BY_CODE: Record<string, number> = {
  VALIDATION: 400,
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
};

/**
 * POST /api/team/timesheet-approvals/bulk-approve  { timesheetIds: string[] } (max 50)
 * Partial success → 200 { data: { approved, failed: [{ id, reason }] } }.
 * Same logic as the `bulkApproveTimesheets` Server Action used by the UI.
 */
export async function POST(req: NextRequest) {
  try {
    const body: unknown = await req.json().catch(() => {
      throw new BadRequestError('Invalid JSON body');
    });
    const result = await bulkApproveTimesheets(body as never);
    if (!result.success) {
      return NextResponse.json(
        result.details === undefined
          ? { error: result.error }
          : { error: result.error, details: result.details },
        { status: STATUS_BY_CODE[result.code ?? ''] ?? 500 },
      );
    }
    const { approved, failed } = result.data;
    return NextResponse.json({ data: { approved, failed } });
  } catch (error) {
    return errorResponse(error);
  }
}
