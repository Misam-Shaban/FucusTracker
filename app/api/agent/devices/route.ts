import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { listAgentDevices } from '@/lib/queries/agent-devices.queries';

export const dynamic = 'force-dynamic';

/**
 * GET /api/agent/devices — the caller's connected devices (the whole org's for admins),
 * including revoked ones. Clerk session, enforced here because middleware skips /api/agent/*.
 */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    return NextResponse.json({ data: await listAgentDevices(actor) });
  } catch (error) {
    return errorResponse(error);
  }
}
