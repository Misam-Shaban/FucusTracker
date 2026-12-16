import { NextResponse, type NextRequest } from 'next/server';

import { revokeAgentDevice } from '@/lib/agent/device-auth';
import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { uuidSchema } from '@/lib/validations/settings';

export const dynamic = 'force-dynamic';

/** DELETE /api/agent/devices/:id — revoke a device (owner or admin). Its tokens stop working at once. */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const actor = await getCurrentUser();
    await revokeAgentDevice(actor, uuidSchema.parse(params.id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
