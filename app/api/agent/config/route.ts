import { NextResponse, type NextRequest } from 'next/server';

import { authenticateAgentRequest } from '@/lib/agent/auth';
import { errorResponse } from '@/lib/errors';
import { getAgentConfig } from '@/lib/queries/agent.queries';

export const dynamic = 'force-dynamic';

/**
 * GET /api/agent/config — screenshot settings, sensitive title patterns and
 * projects + keywords. Agent calls it on startup and every 5 minutes.
 * Auth: device Bearer token or legacy `X-Agent-Key` (NOT Clerk).
 */
export async function GET(req: NextRequest) {
  try {
    const { user } = await authenticateAgentRequest(req);
    return NextResponse.json(await getAgentConfig(user));
  } catch (error) {
    return errorResponse(error);
  }
}
