import { NextResponse, type NextRequest } from 'next/server';

import { approveDeviceAuth } from '@/lib/agent/device-auth';
import { readJsonBody } from '@/lib/agent/request';
import { errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { approveDeviceAuthSchema } from '@/lib/validations/agent-auth';

export const dynamic = 'force-dynamic';

/**
 * POST /api/agent/auth/approve — connect the device showing `userCode` to the caller's account.
 * Clerk session, enforced here because middleware skips /api/agent/*.
 */
export async function POST(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const { userCode } = approveDeviceAuthSchema.parse(await readJsonBody(req));
    const { deviceName } = await approveDeviceAuth(actor, userCode);
    return NextResponse.json({ ok: true, deviceName });
  } catch (error) {
    return errorResponse(error);
  }
}
