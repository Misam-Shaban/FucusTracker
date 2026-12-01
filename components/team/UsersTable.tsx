'use client';

import { MoreHorizontal, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { displayName, managerOptions, useUsers } from '@/hooks/use-users';
import type { Role } from '@/lib/db/schema';
import type { UserListItem } from '@/types/team';

import { DeactivateUserDialog } from './DeactivateUserDialog';
import { EditUserDialog } from './EditUserDialog';
import { InviteUserDialog } from './InviteUserDialog';
import { UserAvatar } from './UserAvatar';
import { UserRoleBadge, UserStatusBadge } from './UserBadges';
import { TableRowsSkeleton } from '@/components/layout/page-skeletons';

type StatusFilter = 'all' | 'active' | 'inactive';

/** Admin: whole org with edit/deactivate. Manager: direct reports, read-only + invite. */
export function UsersTable({ actor }: { actor: { id: string; role: Role } }) {
  const isAdmin = actor.role === 'admin';
  const { data, isLoading, error } = useUsers();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [editing, setEditing] = useState<string | null>(null);
  const [toggling, setToggling] = useState<UserListItem | null>(null);

  const managers = useMemo(() => managerOptions(data), [data]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? []).filter(
      (u) =>
        (status === 'all' || u.isActive === (status === 'active')) &&
        (!q ||
          u.email.toLowerCase().includes(q) ||
          (u.fullName ?? '').toLowerCase().includes(q) ||
          (u.department ?? '').toLowerCase().includes(q)),
    );
  }, [data, query, status]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:max-w-xs sm:flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, department"
            aria-label="Search users"
            className="pl-8"
          />
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
          <SelectTrigger className="sm:w-36" aria-label="Status filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
            <SelectItem value="all">All</SelectItem>
          </SelectContent>
        </Select>
        <div className="sm:ml-auto">
          <InviteUserDialog actorRole={actor.role} managers={managers} />
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden md:table-cell">Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden lg:table-cell">Manager</TableHead>
              <TableHead className="hidden lg:table-cell">Department</TableHead>
              <TableHead>Status</TableHead>
              {isAdmin ? <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRowsSkeleton cols={isAdmin ? 7 : 6} />
            ) : error ? (
              <EmptyRow cols={isAdmin ? 7 : 6} className="text-destructive">
                {error.message}
              </EmptyRow>
            ) : rows.length === 0 ? (
              <EmptyRow cols={isAdmin ? 7 : 6}>
                {data?.length
                  ? 'No users match these filters.'
                  : isAdmin
                    ? 'No users found. Invite your first teammate to get started.'
                    : 'No one reports to you yet. Invite an employee to build your team.'}
              </EmptyRow>
            ) : (
              rows.map((u) => (
                <TableRow key={u.id} className={u.isActive ? undefined : 'opacity-60'}>
                  <TableCell>
                    <Link
                      href={`/team/users/${u.id}`}
                      className="flex items-center gap-2.5 font-medium hover:underline"
                    >
                      <UserAvatar name={u.fullName} email={u.email} src={u.avatarUrl} />
                      <span className="min-w-0">
                        <span className="block truncate">{displayName(u)}</span>
                        {u.designation ? (
                          <span className="block truncate text-xs font-normal text-muted-foreground">
                            {u.designation}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{u.email}</TableCell>
                  <TableCell>
                    <UserRoleBadge role={u.role} />
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">{u.managerName ?? '—'}</TableCell>
                  <TableCell className="hidden lg:table-cell">{u.department ?? '—'}</TableCell>
                  <TableCell>
                    <UserStatusBadge isActive={u.isActive} />
                  </TableCell>
                  {isAdmin ? (
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${displayName(u)}`}>
                            <MoreHorizontal aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link href={`/team/users/${u.id}`}>View profile</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setEditing(u.id)}>Edit</DropdownMenuItem>
                          {u.id !== actor.id ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onSelect={() => setToggling(u)}
                                className={u.isActive ? 'text-destructive focus:text-destructive' : undefined}
                              >
                                {u.isActive ? 'Deactivate' : 'Reactivate'}
                              </DropdownMenuItem>
                            </>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {isAdmin && editing ? (
        <EditUserDialog
          userId={editing}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          managers={managers}
        />
      ) : null}
      {isAdmin && toggling ? (
        <DeactivateUserDialog
          user={{ id: toggling.id, name: displayName(toggling), isActive: toggling.isActive }}
          open
          onOpenChange={(o) => !o && setToggling(null)}
        />
      ) : null}
    </div>
  );
}

function EmptyRow({
  cols,
  className,
  children,
}: {
  cols: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <TableRow>
      <TableCell colSpan={cols} className={`h-24 text-center text-sm text-muted-foreground ${className ?? ''}`}>
        {children}
      </TableCell>
    </TableRow>
  );
}
