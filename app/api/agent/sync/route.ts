import { NextResponse, type NextRequest } from 'next/server';

import { authenticateAgentRequest } from '@/lib/agent/auth';
import { BadRequestError, errorResponse } from '@/lib/errors';
import { getAgentConfig, ingestAgentSync } from '@/lib/queries/agent.queries';
import { agentSyncSchema } from '@/lib/validations/activities';

export const dynamic = 'force-dynamic';

/** 100 samples + 20 × 700KB screenshots, with headroom. */
const MAX_BODY_BYTES = 16 * 1024 * 1024;

/**
 * POST /api/agent/sync — Desktop Agent batch ingest.
 * Auth: device Bearer token or legacy `X-Agent-Key` (NOT Clerk; middleware skips /api/agent/*).
 * → { accepted, rejected, samples, screenshots, errors, config }
 */
export async function POST(req: NextRequest) {
  try {
    const { user } = await authenticateAgentRequest(req);

    const length = Number(req.headers.get('content-length') ?? 0);
    if (length > MAX_BODY_BYTES) throw new BadRequestError('Payload too large');
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) throw new BadRequestError('Payload too large');
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new BadRequestError('Body must be valid JSON');
    }

    const input = agentSyncSchema.parse(json);
    const result = await ingestAgentSync(user, input);
    return NextResponse.json({ ...result, config: await getAgentConfig(user) });
  } catch (error) {
    return errorResponse(error);
  }
}
