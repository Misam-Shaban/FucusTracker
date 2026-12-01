'use client';

import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { UserAvatar } from '@/components/team/UserAvatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { displayName, useUsers } from '@/hooks/use-users';
import { addMember, removeMember } from '@/lib/actions/project.actions';
import type { ProjectMemberRole } from '@/lib/db/schema';
import { qk } from '@/lib/query-keys';
import type { ProjectDetail } from '@/types/team';

const ROLE_LABEL: Record<ProjectMemberRole, string> = { lead: 'Lead', member: 'Member' };

/**
 * Members list; when `canEdit`, add/remove members and switch lead/member.
 * Candidates come from GET /api/users (Admin: everyone, Manager: direct reports).
 */
export function ProjectMembersPanel({ project }: { project: ProjectDetail }) {
  const queryClient = useQueryClient();
  const { data: users } = useUsers(project.canEdit);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [newUserId, setNewUserId] = useState<string>('');
  const [newRole, setNewRole] = useState<ProjectMemberRole>('member');

  const memberIds = new Set(project.members.map((m) => m.userId));
  // Deactivated users are hidden from the picker (modules/team-users.md §9).
  const candidates = (users ?? []).filter((u) => u.isActive && !memberIds.has(u.id));

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.project(project.id) }),
      queryClient.invalidateQueries({ queryKey: qk.projects() }),
    ]);
  }

  async function run(id: string, fn: () => ReturnType<typeof addMember>, success: string) {
    setPendingId(id);
    const result = await fn();
    setPendingId(null);
    if (!result.success) {
      toast.error(result.error);
      return false;
    }
    toast.success(success);
    await refresh();
    return true;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Members</CardTitle>
        <CardDescription>
          {project.stats.activeMembers} active member{project.stats.activeMembers === 1 ? '' : 's'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {project.members.length === 0 ? (
          <p className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            This project has no members, so nobody can log time to it.
          </p>
        ) : (
          <ul className="divide-y">
            {project.members.map((m) => (
              <li key={m.userId} className="flex items-center gap-3 py-2">
                <UserAvatar name={m.fullName} email={m.email} src={m.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <Link href={`/team/users/${m.userId}`} className="block truncate text-sm font-medium hover:underline">
                    {displayName(m)}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">
                    {m.email}
                    {m.isActive ? '' : ' · inactive'}
                  </p>
                </div>
                {project.canEdit ? (
                  <>
                    <Select
                      value={m.roleInProject}
                      disabled={pendingId === m.userId}
                      onValueChange={(role) =>
                        void run(
                          m.userId,
                          () => addMember(project.id, { userId: m.userId, roleInProject: role as ProjectMemberRole }),
                          `${displayName(m)} is now ${ROLE_LABEL[role as ProjectMemberRole].toLowerCase()}`,
                        )
                      }
                    >
                      <SelectTrigger className="h-8 w-28" aria-label={`Role of ${displayName(m)}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="lead">Lead</SelectItem>
                        <SelectItem value="member">Member</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={pendingId === m.userId}
                      aria-label={`Remove ${displayName(m)}`}
                      onClick={() =>
                        void run(
                          m.userId,
                          () => removeMember(project.id, m.userId),
                          `${displayName(m)} removed`,
                        )
                      }
                    >
                      <X aria-hidden />
                    </Button>
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">{ROLE_LABEL[m.roleInProject]}</span>
                )}
              </li>
            ))}
          </ul>
        )}

        {project.canEdit ? (
          <form
            className="flex flex-col gap-2 border-t pt-4 sm:flex-row"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newUserId) return;
              const user = candidates.find((u) => u.id === newUserId);
              const ok = await run(
                'new',
                () => addMember(project.id, { userId: newUserId, roleInProject: newRole }),
                `${user ? displayName(user) : 'Member'} added`,
              );
              if (ok) {
                setNewUserId('');
                setNewRole('member');
              }
            }}
          >
            <Select value={newUserId} onValueChange={setNewUserId}>
              <SelectTrigger className="sm:flex-1" aria-label="User to add">
                <SelectValue placeholder={candidates.length ? 'Add a member…' : 'No one else to add'} />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {displayName(u)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={newRole} onValueChange={(v) => setNewRole(v as ProjectMemberRole)}>
              <SelectTrigger className="sm:w-28" aria-label="Role for new member">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="lead">Lead</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" disabled={!newUserId || pendingId === 'new'}>
              Add
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
