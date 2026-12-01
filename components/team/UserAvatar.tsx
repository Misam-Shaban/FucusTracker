import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

export function initials(name: string | null | undefined, fallback = '?'): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback.slice(0, 1).toUpperCase();
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase();
}

export function UserAvatar({
  name,
  email,
  src,
  className,
}: {
  name: string | null;
  email?: string;
  src: string | null;
  className?: string;
}) {
  return (
    <Avatar className={cn('size-8', className)}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback className="text-xs">{initials(name, email)}</AvatarFallback>
    </Avatar>
  );
}
