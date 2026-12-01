import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { listActiveAgentKeys } from '@/lib/queries/settings.queries';

export const dynamic = 'force-dynamic';

/**
 * GET /api/agent/keys — the caller's own non-revoked keys (prefix only, never the hash).
 * Unlike the other /api/agent/* routes this uses the Clerk session, not `X-Agent-Key`:
 * middleware skips the session gate for /api/agent/*, so getCurrentUser() enforces it.
 */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    return NextResponse.json({ data: await listActiveAgentKeys(actor.organizationId, actor.id) });
  } catch (error) {
    return errorResponse(error);
  }
}
