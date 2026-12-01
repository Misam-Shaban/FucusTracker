import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { getOrgSettings } from '@/lib/queries/settings.queries';

export const dynamic = 'force-dynamic';

/** GET /api/settings/org — the org's settings (Admin). Updates go through `updateOrgSettings`. */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    return NextResponse.json({ data: await getOrgSettings(actor.organizationId) });
  } catch (error) {
    return errorResponse(error);
  }
}
