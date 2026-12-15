'use client';

import { useQueryClient } from '@tanstack/react-query';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useProject } from '@/hooks/use-projects';
import { archiveProject } from '@/lib/actions/project.actions';
import { qk } from '@/lib/query-keys';
import { formatDuration } from '@/lib/time';
import { formatIsoInTZ } from '@/lib/week';

import { BudgetBar, ColorDot, ProjectStatusBadge } from './ProjectBadges';
import { ProjectFormDialog } from './ProjectFormDialog';
import { ProjectMembersPanel } from './ProjectMembersPanel';
import { DetailPageSkeleton } from '@/components/layout/page-skeletons';

/** Detail: stats, members, recent entries (modules/projects.md §7). */
export function ProjectDetailView({ projectId, actorId }: { projectId: string; actorId: string }) {
  const queryClient = useQueryClient();
  const timeZone = useUserTimeZone();
  const { data: project, isLoading, error } = useProject(projectId);
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [pending, setPending] = useState(false);

  if (isLoading) return <DetailPageSkeleton label="Loading project…" />;
  if (error || !project) {
    return <p className="text-sm text-destructive">{error?.message ?? 'Project not found'}</p>;
  }

  async function confirmArchive() {
    setPending(true);
    const result = await archiveProject(projectId);
    setPending(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('Project archived');
    setArchiving(false);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.project(projectId) }),
      queryClient.invalidateQueries({ queryKey: qk.projects() }),
    ]);
  }

  return (
    <div className="space-y-6">
      <Link
        href="/track/projects"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Projects
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
            <ColorDot color={project.color} className="size-3.5" />
            {project.name}
            {project.code ? (
              <span className="font-mono text-base font-normal text-muted-foreground">{project.code}</span>
            ) : null}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <ProjectStatusBadge status={project.status} />
            <span>{project.isBillableDefault ? 'Billable' : 'Non-billable'} by default</span>
            <span aria-hidden>·</span>
            <span>Created {formatIsoInTZ(project.createdAt, timeZone, 'd MMM yyyy')}</span>
          </div>
          {project.description ? <p className="max-w-2xl text-sm">{project.description}</p> : null}
        </div>
        {project.canEdit ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setEditing(true)}>
              Edit
            </Button>
            {project.status !== 'archived' ? (
              <Button variant="outline" onClick={() => setArchiving(true)}>
                Archive
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Hours logged" value={`${project.stats.totalHoursLogged}h`} />
        <Stat label="Active members" value={String(project.stats.activeMembers)} />
        <Stat
          label="Last entry"
          value={
            project.stats.lastEntryAt
              ? formatDistanceToNow(parseISO(project.stats.lastEntryAt), { addSuffix: true })
              : '—'
          }
        />
      </div>

      {project.stats.budgetHours ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Budget</CardTitle>
          </CardHeader>
          <CardContent>
            <BudgetBar logged={project.stats.totalHoursLogged} budget={project.stats.budgetHours} />
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <ProjectMembersPanel project={project} />
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent entries</CardTitle>
          </CardHeader>
          <CardContent>
            {project.recentEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground">No time logged yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {project.recentEntries.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 py-2">
                    <span className="w-24 shrink-0 text-muted-foreground">
                      {format(parseISO(e.entryDate), 'EEE d MMM')}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium">{e.userName ?? 'Unknown'}</span>
                      {e.description ? <span className="text-muted-foreground"> — {e.description}</span> : null}
                    </span>
                    <span className="tabular-nums">{formatDuration(e.durationSeconds)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {editing ? (
        <ProjectFormDialog open onOpenChange={setEditing} project={project} actorId={actorId} />
      ) : null}

      <AlertDialog open={archiving} onOpenChange={setArchiving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive {project.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              No new time can be logged to it. Existing entries and reports stay intact. You can
              reactivate it later by editing its status.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: 'destructive' })}
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                void confirmArchive();
              }}
            >
              {pending ? 'Archiving…' : 'Archive'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="space-y-1 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  );
}
