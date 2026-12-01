import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';

import { AVATAR_MAX_BYTES } from '@/lib/avatar';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { BadRequestError, errorResponse } from '@/lib/errors';
import { getCurrentUser } from '@/lib/permissions';
import { avatarStoragePath, removeAvatars, uploadAvatar } from '@/lib/storage';

export const dynamic = 'force-dynamic';

type ImageExt = 'jpg' | 'png' | 'webp';

/** Sniff the real type from magic bytes — never trust the client's Content-Type. */
function sniffImage(b: Uint8Array): { ext: ImageExt; mime: string } | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: 'png', mime: 'image/png' };
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

/**
 * POST /api/settings/profile/avatar — multipart `file` (JPG/PNG/WebP, ≤ 2MB).
 * Stores at `{org_id}/{user_id}/avatar.{ext}` in the public `avatars` bucket
 * and saves the public URL on `users.avatar_url`. Route handler (not a Server
 * Action) because Server Actions cap request bodies at 1MB.
 */
export async function POST(req: NextRequest) {
  try {
    const actor = await getCurrentUser();
    const declared = Number(req.headers.get('content-length') ?? 0);
    if (declared > AVATAR_MAX_BYTES + 64 * 1024) throw new BadRequestError('Avatar must be 2MB or smaller');

    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof Blob)) throw new BadRequestError('Attach an image as `file`');
    if (file.size === 0) throw new BadRequestError('File is empty');
    if (file.size > AVATAR_MAX_BYTES) throw new BadRequestError('Avatar must be 2MB or smaller');

    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffImage(bytes);
    if (!kind) throw new BadRequestError('Use a JPG, PNG or WebP image');

    const path = avatarStoragePath(actor.organizationId, actor.id, kind.ext);
    const url = await uploadAvatar(path, bytes, kind.mime);
    await db
      .update(users)
      .set({ avatarUrl: url })
      .where(and(eq(users.organizationId, actor.organizationId), eq(users.id, actor.id)));

    const others = (['jpg', 'png', 'webp'] as const).filter((e) => e !== kind.ext);
    await removeAvatars(others.map((e) => avatarStoragePath(actor.organizationId, actor.id, e)));

    revalidatePath('/', 'layout');
    return NextResponse.json({ data: { avatarUrl: url } });
  } catch (error) {
    return errorResponse(error);
  }
}
