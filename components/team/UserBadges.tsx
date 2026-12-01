import { Badge } from '@/components/ui/badge';
import type { Role } from '@/lib/db/schema';
import { cn } from '@/lib/utils';

const ROLE_STYLES: Record<Role, string> = {
  admin: 'border-transparent bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200',
  manager: 'border-transparent bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
  employee: 'border-transparent bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200',
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  manager: 'Manager',
  employee: 'Employee',
};

export function UserRoleBadge({ role }: { role: Role }) {
  return <Badge className={cn('font-medium shadow-none', ROLE_STYLES[role])}>{ROLE_LABELS[role]}</Badge>;
}

export function UserStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'gap-1.5 font-medium',
        isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground',
      )}
    >
      <span
        aria-hidden
        className={cn('size-1.5 rounded-full', isActive ? 'bg-emerald-500' : 'bg-zinc-400')}
      />
      {isActive ? 'Active' : 'Inactive'}
    </Badge>
  );
}
