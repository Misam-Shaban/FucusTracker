import { NextResponse } from 'next/server';

import { errorResponse } from '@/lib/errors';
import { getCurrentUser, requireRole } from '@/lib/permissions';
import { listCategoriesWithRules } from '@/lib/queries/settings.queries';

export const dynamic = 'force-dynamic';

/** GET /api/settings/categories — activity categories, each with its rules (Admin). */
export async function GET() {
  try {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin']);
    return NextResponse.json({ data: await listCategoriesWithRules(actor.organizationId) });
  } catch (error) {
    return errorResponse(error);
  }
}
