import { NextResponse, type NextRequest } from 'next/server';

import { pollDeviceAuth } from '@/lib/agent/device-auth';
import { errorResponse } from '@/lib/errors';
import { deviceCodeSchema } from '@/lib/validations/agent-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/agent/auth/poll?deviceCode= — public; the device code is the credential.
 * 200 pending | 200 approved + tokens (once) | 410 expired or consumed | 404 unknown code.
 */
export async function GET(req: NextRequest) {
  try {
    const deviceCode = deviceCodeSchema.parse(req.nextUrl.searchParams.get('deviceCode'));
    const result = await pollDeviceAuth(deviceCode);
    const gone = result.status === 'expired' || result.status === 'consumed';
    return NextResponse.json(result, { status: gone ? 410 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
