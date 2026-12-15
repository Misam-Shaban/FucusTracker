import { NextResponse, type NextRequest } from 'next/server';

import { AgentReleaseMissingError, createAgentDownload } from '@/lib/agent/download';
import { errorResponse, ForbiddenError } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { StorageError } from '@/lib/storage';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const CHUNK_BYTES = 256 * 1024;

/** Vercel caps buffered function responses at 4.5 MB but not streamed ones; the exe is ~20 MB. */
function streamBuffer(buffer: Buffer): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= buffer.length) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(buffer.subarray(offset, offset + CHUNK_BYTES)));
      offset += CHUNK_BYTES;
    },
  });
}

/**
 * GET /api/agent/download — Desktop Agent ZIP pre-configured with a new API key.
 * Clerk session, enforced here because middleware skips /api/agent/*.
 * 409 when the caller is at the active-key limit.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    // This GET creates a key, so don't let links on other sites trigger it.
    if (req.headers.get('sec-fetch-site') === 'cross-site') {
      throw new ForbiddenError('Download the agent from Settings → Desktop Agent.');
    }
    const zip = await createAgentDownload(actor, process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin);
    return new Response(streamBuffer(zip), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="FocusTrackerAgent.zip"',
        'Cache-Control': 'no-store',
        'X-Key-Auto-Created': '1',
      },
    });
  } catch (error) {
    if (error instanceof AgentReleaseMissingError) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (error instanceof StorageError) {
      console.error('[agent] download failed:', error);
      return NextResponse.json({ error: 'Could not load the Desktop Agent from storage. Try again later.' }, { status: 500 });
    }
    return errorResponse(error);
  }
}
