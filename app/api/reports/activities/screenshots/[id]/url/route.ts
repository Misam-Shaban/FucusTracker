import { NextResponse, type NextRequest } from 'next/server';

import { errorResponse, NotFoundError } from '@/lib/errors';
import { getAllowedUserIds, getCurrentUser } from '@/lib/permissions';
import { getScreenshotForViewer } from '@/lib/queries/reports-activities.queries';
import { createSignedUrl, SIGNED_URL_TTL_SECONDS, StorageError } from '@/lib/storage';
import { screenshotUrlQuerySchema } from '@/lib/validations/activities';
import { formatInTZ } from '@/lib/week';

// Per-user, auth-scoped data: never prerender or cache.
export const dynamic = 'force-dynamic';

/**
 * GET /api/reports/activities/screenshots/:id/url[?download=1]
 * Fresh 1-hour signed URL (used when a gallery URL expired, and for downloads).
 * Employee → own; Manager → self + team; Admin → org. Others → 404.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const actor = await getCurrentUser();
    const q = screenshotUrlQuerySchema.parse({
      id: params.id,
      download: req.nextUrl.searchParams.get('download') ?? undefined,
    });
    const scope = { organizationId: actor.organizationId, userIds: await getAllowedUserIds(actor) };
    const shot = await getScreenshotForViewer(scope, q.id);
    const filename = `screenshot_${formatInTZ(shot.capturedAt, actor.timezone, 'yyyy-MM-dd_HH-mm')}.jpg`;
    try {
      const url = await createSignedUrl(shot.storagePath, { download: q.download ? filename : undefined });
      const expiresAt = new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString();
      return NextResponse.json({ data: { url, expiresAt } });
    } catch (error) {
      if (error instanceof StorageError) {
        console.error('[screenshots/url]', error.message);
        throw new NotFoundError('Screenshot file is not available');
      }
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
