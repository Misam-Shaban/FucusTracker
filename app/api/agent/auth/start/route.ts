import { NextResponse, type NextRequest } from 'next/server';

import { startDeviceAuth } from '@/lib/agent/device-auth';
import { readJsonBody, siteUrl } from '@/lib/agent/request';
import { errorResponse } from '@/lib/errors';
import { startDeviceAuthSchema } from '@/lib/validations/agent-auth';

export const dynamic = 'force-dynamic';

/** POST /api/agent/auth/start — begin a device login. Public: the agent has no credentials yet. */
export async function POST(req: NextRequest) {
  try {
    const input = startDeviceAuthSchema.parse(await readJsonBody(req));
    const { deviceCode, userCode, expiresIn } = await startDeviceAuth(input);
    return NextResponse.json({
      deviceCode,
      userCode,
      verificationUrl: `${siteUrl(req)}/desktop-login?code=${userCode}`,
      expiresIn,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
