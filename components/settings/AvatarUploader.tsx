'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ChangeEvent } from 'react';
import { toast } from 'sonner';

import { UserAvatar } from '@/components/team/UserAvatar';
import { Button } from '@/components/ui/button';
import { updateSelf } from '@/lib/actions/user.actions';
import { AVATAR_MAX_BYTES, AVATAR_MIME_TYPES, AVATAR_SIZE_PX, isUploadedAvatarUrl } from '@/lib/avatar';
import { qk } from '@/lib/query-keys';

/** Center-crop to a square and scale to 256px JPEG. Falls back to the original file if the browser can't decode it. */
async function resizeToSquare(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE_PX;
    canvas.height = AVATAR_SIZE_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      AVATAR_SIZE_PX,
      AVATAR_SIZE_PX,
    );
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Avatar upload to Supabase Storage (`avatars` bucket) via /api/settings/profile/avatar. */
export function AvatarUploader({
  userId,
  name,
  email,
  avatarUrl,
}: {
  userId: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(avatarUrl);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.me() }),
      queryClient.invalidateQueries({ queryKey: qk.user(userId) }),
      queryClient.invalidateQueries({ queryKey: qk.users() }),
    ]);
    router.refresh();
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!(AVATAR_MIME_TYPES as readonly string[]).includes(file.type)) {
      toast.error('Use a JPG, PNG or WebP image');
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      toast.error('Avatar must be 2MB or smaller');
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.set('file', await resizeToSquare(file), 'avatar.jpg');
      const res = await fetch('/api/settings/profile/avatar', { method: 'POST', body });
      const json = (await res.json().catch(() => null)) as { data?: { avatarUrl: string }; error?: string } | null;
      if (!res.ok || !json?.data) throw new Error(json?.error ?? `Upload failed (${res.status})`);
      setPreview(json.data.avatarUrl);
      toast.success('Avatar updated');
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    setBusy(true);
    const result = await updateSelf({ avatarUrl: null });
    setBusy(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setPreview(null);
    toast.success('Avatar removed');
    await refresh();
  }

  return (
    <div className="flex items-center gap-4">
      <UserAvatar name={name} email={email} src={preview} className="size-16 text-lg" />
      <div className="space-y-1.5">
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? 'Uploading…' : 'Upload photo'}
          </Button>
          {preview ? (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
              Remove
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          JPG, PNG or WebP, up to 2MB. Cropped to a square.
          {preview && !isUploadedAvatarUrl(preview) ? ' Currently using your sign-in provider photo.' : ''}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={AVATAR_MIME_TYPES.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={onFile}
        />
      </div>
    </div>
  );
}
