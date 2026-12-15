import 'server-only';

import { AVATAR_MAX_BYTES, AVATAR_MIME_TYPES, AVATARS_BUCKET } from '@/lib/avatar';

/**
 * Supabase Storage helper for screenshots (private bucket `screenshots`) and
 * avatars (public bucket `avatars`).
 * Talks to the Storage REST API with the service-role key (server only) —
 * no supabase-js dependency needed. Path convention (02-database-schema.md):
 *   {organization_id}/{user_id}/{YYYY-MM-DD}/{uuid}.jpg
 */

export const SCREENSHOTS_BUCKET = 'screenshots';
/** Signed URL lifetime (1 hour). */
export const SIGNED_URL_TTL_SECONDS = 3600;

export class StorageError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

function storageEnv(): { baseUrl: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new StorageError('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set');
  }
  return { baseUrl: `${url.replace(/\/$/, '')}/storage/v1`, key };
}

function headers(key: string, extra?: Record<string, string>): Record<string, string> {
  return { apikey: key, Authorization: `Bearer ${key}`, ...extra };
}

/** Encode each path segment (keeps the `/` separators). */
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

export function screenshotStoragePath(orgId: string, userId: string, dateKey: string, id: string): string {
  return `${orgId}/${userId}/${dateKey}/${id}.jpg`;
}

async function failure(res: Response, action: string): Promise<StorageError> {
  const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
  return new StorageError(`${action} failed (${res.status}): ${body?.message ?? body?.error ?? res.statusText}`, res.status);
}

/** Upload bytes; never overwrites an existing object. */
export async function uploadScreenshot(path: string, bytes: Uint8Array, contentType = 'image/jpeg'): Promise<void> {
  const { baseUrl, key } = storageEnv();
  const res = await fetch(`${baseUrl}/object/${SCREENSHOTS_BUCKET}/${encodePath(path)}`, {
    method: 'POST',
    headers: headers(key, { 'Content-Type': contentType, 'x-upsert': 'false', 'Cache-Control': 'max-age=3600' }),
    body: Buffer.from(bytes),
    cache: 'no-store',
  });
  if (!res.ok) throw await failure(res, 'Upload');
}

/** Best-effort delete (used to roll back an upload whose DB insert failed). */
export async function removeScreenshot(path: string): Promise<void> {
  const { baseUrl, key } = storageEnv();
  await fetch(`${baseUrl}/object/${SCREENSHOTS_BUCKET}`, {
    method: 'DELETE',
    headers: headers(key, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: [path] }),
    cache: 'no-store',
  }).catch(() => undefined);
}

function withDownload(url: string, download?: string): string {
  if (download === undefined) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}download=${encodeURIComponent(download)}`;
}

/**
 * Signed URL for one object. `download` (a filename) makes the browser save
 * it instead of displaying it. Throws StorageError (404 if the object is missing).
 */
export async function createSignedUrl(
  path: string,
  opts: { expiresIn?: number; download?: string } = {},
): Promise<string> {
  const { baseUrl, key } = storageEnv();
  const res = await fetch(`${baseUrl}/object/sign/${SCREENSHOTS_BUCKET}/${encodePath(path)}`, {
    method: 'POST',
    headers: headers(key, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ expiresIn: opts.expiresIn ?? SIGNED_URL_TTL_SECONDS }),
    cache: 'no-store',
  });
  if (!res.ok) throw await failure(res, 'Sign URL');
  const body = (await res.json()) as { signedURL?: string };
  if (!body.signedURL) throw new StorageError('Sign URL failed: empty response');
  return withDownload(`${baseUrl}${body.signedURL}`, opts.download);
}

/**
 * Sign many paths in one request. Missing objects (or a missing bucket / storage
 * outage) map to `null` so a gallery can still render placeholders.
 */
export async function createSignedUrls(
  paths: readonly string[],
  expiresIn = SIGNED_URL_TTL_SECONDS,
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>(paths.map((p) => [p, null]));
  if (paths.length === 0) return out;
  try {
    const { baseUrl, key } = storageEnv();
    const res = await fetch(`${baseUrl}/object/sign/${SCREENSHOTS_BUCKET}`, {
      method: 'POST',
      headers: headers(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn, paths }),
      cache: 'no-store',
    });
    if (!res.ok) throw await failure(res, 'Batch sign');
    const rows = (await res.json()) as Array<{ path: string | null; signedURL: string | null; error: string | null }>;
    for (const r of rows) {
      if (r.path && r.signedURL && !r.error) out.set(r.path, `${baseUrl}${r.signedURL}`);
    }
  } catch (error) {
    console.error('[storage] batch sign failed:', error instanceof Error ? error.message : error);
  }
  return out;
}

// ─── Avatars (public bucket `avatars`, modules/settings.md §7) ─────────────

let avatarsBucketReady = false;

/** Create the public `avatars` bucket on first use if it doesn't exist (idempotent). */
async function ensureAvatarsBucket(baseUrl: string, key: string): Promise<void> {
  if (avatarsBucketReady) return;
  const res = await fetch(`${baseUrl}/bucket`, {
    method: 'POST',
    headers: headers(key, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      id: AVATARS_BUCKET,
      name: AVATARS_BUCKET,
      public: true,
      file_size_limit: AVATAR_MAX_BYTES,
      allowed_mime_types: [...AVATAR_MIME_TYPES],
    }),
    cache: 'no-store',
  });
  // 409 / "already exists" (some Storage versions answer 400) are fine.
  if (!res.ok && res.status !== 409) {
    const body = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
    const msg = `${body?.message ?? ''} ${body?.error ?? ''}`.toLowerCase();
    if (!msg.includes('exist') && !msg.includes('duplicate')) {
      throw new StorageError(`Create bucket failed (${res.status}): ${msg.trim() || res.statusText}`, res.status);
    }
  }
  avatarsBucketReady = true;
}

export function avatarStoragePath(orgId: string, userId: string, ext: 'jpg' | 'png' | 'webp'): string {
  return `${orgId}/${userId}/avatar.${ext}`;
}

/**
 * Upload (overwrite) a user's avatar and return its public URL. A `?v=` stamp
 * busts CDN/browser caches since the path is stable.
 */
export async function uploadAvatar(path: string, bytes: Uint8Array, contentType: string): Promise<string> {
  const { baseUrl, key } = storageEnv();
  await ensureAvatarsBucket(baseUrl, key);
  const res = await fetch(`${baseUrl}/object/${AVATARS_BUCKET}/${encodePath(path)}`, {
    method: 'POST',
    headers: headers(key, { 'Content-Type': contentType, 'x-upsert': 'true', 'Cache-Control': 'max-age=3600' }),
    body: Buffer.from(bytes),
    cache: 'no-store',
  });
  if (!res.ok) throw await failure(res, 'Avatar upload');
  return `${baseUrl}/object/public/${AVATARS_BUCKET}/${encodePath(path)}?v=${Date.now()}`;
}

/** Best-effort removal of other-extension leftovers when the format changes. */
export async function removeAvatars(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { baseUrl, key } = storageEnv();
  await fetch(`${baseUrl}/object/${AVATARS_BUCKET}`, {
    method: 'DELETE',
    headers: headers(key, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: paths }),
    cache: 'no-store',
  }).catch(() => undefined);
}

// ─── Desktop Agent releases (private bucket `agent-releases`) ───────────────

export const AGENT_RELEASES_BUCKET = 'agent-releases';

/** Download an object from `agent-releases`; null if the object or bucket doesn't exist. */
export async function downloadAgentRelease(path: string): Promise<Buffer | null> {
  const { baseUrl, key } = storageEnv();
  const res = await fetch(`${baseUrl}/object/${AGENT_RELEASES_BUCKET}/${encodePath(path)}`, {
    headers: headers(key),
    cache: 'no-store',
  });
  if (res.ok) return Buffer.from(await res.arrayBuffer());
  // Storage reports a missing object as HTTP 400 with `statusCode: "404"` in the body.
  const body = (await res.clone().json().catch(() => null)) as { statusCode?: string | number } | null;
  if (res.status === 404 || String(body?.statusCode) === '404') return null;
  throw await failure(res, 'Agent release download');
}
