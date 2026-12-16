import { NextResponse, type NextRequest } from 'next/server';

import { refreshDeviceTokens } from '@/lib/agent/device-auth';
import { readJsonBody } from '@/lib/agent/request';
import { errorResponse, UnauthenticatedError } from '@/lib/errors';
import { refreshDeviceAuthSchema } from '@/lib/validations/agent-auth';

export const dynamic = 'force-dynamic';

/** POST /api/agent/auth/refresh — rotate a device's token pair. The refresh token is the credential. */
export async function POST(req: NextRequest) {
  try {
    const body = refreshDeviceAuthSchema.safeParse(await readJsonBody(req));
    if (!body.success) throw new UnauthenticatedError('Unauthorized');
    const tokens = await refreshDeviceTokens(body.data.refreshToken);
    return NextResponse.json(tokens, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
