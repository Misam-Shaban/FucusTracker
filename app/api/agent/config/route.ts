import { NextResponse, type NextRequest } from 'next/server';

import { authenticateAgent } from '@/lib/agent/auth';
import { errorResponse } from '@/lib/errors';
import { getAgentConfig } from '@/lib/queries/agent.queries';

export const dynamic = 'force-dynamic';

/**
 * GET /api/agent/config — screenshot settings, sensitive title patterns and
 * projects + keywords. Agent calls it on startup and every 5 minutes.
 * Auth: `X-Agent-Key` (NOT Clerk).
 */
export async function GET(req: NextRequest) {
  try {
    const { user } = await authenticateAgent(req);
    return NextResponse.json(await getAgentConfig(user));
  } catch (error) {
    return errorResponse(error);
  }
}
