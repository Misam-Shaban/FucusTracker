'use client';

import { FolderKanban, LayoutGrid, List, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { useUserTimeZone } from '@/components/providers/timezone-provider';
import { Button } from '@/components/ui/button';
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
import { useProjects } from '@/hooks/use-projects';
import type { ProjectStatus, Role } from '@/lib/db/schema';
import { cn } from '@/lib/utils';
import { formatIsoInTZ } from '@/lib/week';
import type { ProjectListItem } from '@/types/team';

import { BudgetBar, ColorDot, ProjectStatusBadge } from './ProjectBadges';
import { ProjectCard } from './ProjectCard';
import { ProjectFormDialog } from './ProjectFormDialog';
import { TableSkeleton } from '@/components/layout/page-skeletons';
import { EmptyState } from '@/components/layout/empty-state';

type StatusFilter = ProjectStatus | 'all';
type SortKey = 'name' | 'hours' | 'created';

const SORTERS: Record<SortKey, (a: ProjectListItem, b: ProjectListItem) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  hours: (a, b) => b.totalHoursLogged - a.totalHoursLogged,
  created: (a, b) => b.createdAt.localeCompare(a.createdAt),
};

/** List with search, status filter, sort; table or card grid. */
export function ProjectsTable({ actor }: { actor: { id: string; role: Role } }) {
  const canCreate = actor.role === 'admin' || actor.role === 'manager';
  const timeZone = useUserTimeZone();
  const { data, isLoading, error } = useProjects();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [sort, setSort] = useState<SortKey>('name');
  const [view, setView] = useState<'table' | 'grid'>('table');
  const [creating, setCreating] = useState(false);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? [])
      .filter(
        (p) =>
          (status === 'all' || p.status === status) &&
          (!q || p.name.toLowerCase().includes(q) || (p.code ?? '').toLowerCase().includes(q)),
      )
      .sort(SORTERS[sort]);
  }, [data, query, status, sort]);

  const empty = data?.length
    ? { title: 'No projects match these filters.', description: 'Try a different search or status.' }
    : canCreate
      ? { title: 'No projects found.', description: 'Create one to get started.' }
      : {
          title: 'You are not assigned to any projects yet.',
          description: 'Ask your manager to add you to a project.',
        };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative sm:max-w-xs sm:flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or code"
            aria-label="Search projects"
            className="pl-8"
          />
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
          <SelectTrigger className="sm:w-36" aria-label="Status filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
            <SelectItem value="all">All statuses</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
          <SelectTrigger className="sm:w-40" aria-label="Sort by">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="name">Sort: Name</SelectItem>
            <SelectItem value="hours">Sort: Hours logged</SelectItem>
            <SelectItem value="created">Sort: Newest</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex rounded-md border p-0.5" role="group" aria-label="View">
          {(
            [
              ['table', List, 'Table view'],
              ['grid', LayoutGrid, 'Card view'],
            ] as const
          ).map(([v, Icon, label]) => (
            <Button
              key={v}
              variant="ghost"
              size="icon"
              className={cn('size-8', view === v && 'bg-accent')}
              aria-label={label}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              <Icon aria-hidden />
            </Button>
          ))}
        </div>
        {canCreate ? (
          <Button className="sm:ml-auto" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            New project
          </Button>
        ) : null}
      </div>

      {isLoading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : error ? (
        <p className="py-10 text-center text-sm text-destructive">{error.message}</p>
      ) : rows.length === 0 ? (
        <EmptyState icon={FolderKanban} title={empty.title} description={empty.description} />
      ) : view === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead className="hidden sm:table-cell">Code</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell text-right">Members</TableHead>
                <TableHead className="text-right">Logged</TableHead>
                <TableHead className="hidden lg:table-cell w-48">Budget</TableHead>
                <TableHead className="hidden lg:table-cell">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.id} className={p.status === 'archived' ? 'opacity-60' : undefined}>
                  <TableCell>
                    <Link
                      href={`/track/projects/${p.id}`}
                      className="flex items-center gap-2 font-medium hover:underline"
                    >
                      <ColorDot color={p.color} />
                      {p.name}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs sm:table-cell">{p.code ?? '—'}</TableCell>
                  <TableCell>
                    <ProjectStatusBadge status={p.status} />
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">{p.memberCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.totalHoursLogged}h</TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {p.budgetHours ? (
                      <BudgetBar logged={p.totalHoursLogged} budget={p.budgetHours} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">
                    {formatIsoInTZ(p.createdAt, timeZone, 'd MMM yyyy')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {canCreate && creating ? (
        <ProjectFormDialog open onOpenChange={setCreating} actorId={actor.id} />
      ) : null}
    </div>
  );
}
