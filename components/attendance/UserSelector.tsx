'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { displayName, useUsers } from '@/hooks/use-users';

const SELF = '__self__';

/**
 * Manager/Admin switch between their own attendance and someone they can see
 * (Admin: everyone in the org; Manager: direct reports — /api/users is role-scoped).
 */
export function UserSelector({
  selfId,
  value,
  onChange,
  className,
}: {
  /** The viewer (listed once, as "Me"). */
  selfId: string;
  /** undefined = self. */
  value: string | undefined;
  onChange: (userId: string | undefined) => void;
  className?: string;
}) {
  const { data: users, isLoading } = useUsers();
  return (
    <Select value={value ?? SELF} onValueChange={(v) => onChange(v === SELF ? undefined : v)}>
      <SelectTrigger className={className ?? 'w-56'} aria-label="Team member">
        <SelectValue placeholder={isLoading ? 'Loading…' : 'Select a person'} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={SELF}>Me</SelectItem>
        {(users ?? [])
          .filter((u) => u.id !== selfId && (u.isActive || u.id === value))
          .map((u) => (
            <SelectItem key={u.id} value={u.id}>
              {displayName(u)}
              {u.isActive ? '' : ' (inactive)'}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
}
