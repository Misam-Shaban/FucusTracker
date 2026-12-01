/**
 * Avatar upload constants (modules/settings.md §7). Client-safe: shared by the
 * uploader, the upload route and Clerk sync (which must not overwrite an
 * avatar the user uploaded themselves).
 */

export const AVATARS_BUCKET = 'avatars';
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Client-side resize target (square). */
export const AVATAR_SIZE_PX = 256;

/** Public-URL fragment identifying an avatar stored in our bucket. */
export const AVATAR_PUBLIC_URL_FRAGMENT = `/storage/v1/object/public/${AVATARS_BUCKET}/`;

export function isUploadedAvatarUrl(url: string | null | undefined): boolean {
  return Boolean(url?.includes(AVATAR_PUBLIC_URL_FRAGMENT));
}
