import { NextResponse } from 'next/server';

import { getAgentRelease } from '@/lib/agent/download';
import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

/**
 * GET /api/agent/release-info — version, size and date of the downloadable agent
 * (`data: null` if none is published). Clerk session, enforced here because
 * middleware skips /api/agent/*.
 */
export async function GET() {
  try {
    await getCurrentUser();
    return NextResponse.json({ data: await getAgentRelease() });
  } catch (error) {
    return errorResponse(error);
  }
}
