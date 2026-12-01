'use client';

import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Pagination } from '@/components/team/Pagination';
import { UserAvatar } from '@/components/team/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { ReportUrlPatch, ReportUrlState } from '@/hooks/use-report-url-state';
import { useTimeDetails } from '@/hooks/use-time-reports';
import { cn } from '@/lib/utils';
import type { DetailsSortField } from '@/lib/validations/reports';

import { formatDateKey, formatDuration, formatTime } from './report-format';
import { ReportEmptyState, ReportError } from './ReportEmptyState';

const SEARCH_DEBOUNCE_MS = 350;

function SortHeader({
  field,
  label,
  state,
  update,
  className,
}: {
  field: DetailsSortField;
  label: string;
  state: ReportUrlState;
  update: (patch: ReportUrlPatch) => void;
  className?: string;
}) {
  const active = state.sort === field;
  const Icon = !active ? ArrowUpDown : state.dir === 'asc' ? ArrowUp : ArrowDown;
  const nextDir = active && state.dir === 'desc' ? 'asc' : 'desc';
  return (
    <TableHead className={className} aria-sort={active ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className={cn(
          'inline-flex items-center gap-1 hover:text-foreground',
          active && 'text-foreground',
        )}
        onClick={() =>
          update({ sort: field === 'date' ? null : field, dir: nextDir === 'desc' ? null : nextDir })
        }
      >
        {label}
        <Icon className="size-3.5" aria-hidden />
      </button>
    </TableHead>
  );
}

/** Row-per-entry table: server-side sort, 50/page, debounced description search. */
export function DetailsView({
  state,
  update,
  timeZone,
  showUser,
}: {
  state: ReportUrlState;
  update: (patch: ReportUrlPatch) => void;
  timeZone: string;
  showUser: boolean;
}) {
  const { data, isLoading, error, isPlaceholderData } = useTimeDetails(state, true);
  const [search, setSearch] = useState(state.search);
  const pushed = useRef(state.search);

  // URL → input, but only for changes we didn't make (back/forward, shared links),
  // so a URL update landing mid-typing never clobbers newer keystrokes.
  useEffect(() => {
    if (state.search !== pushed.current) {
      pushed.current = state.search;
      setSearch(state.search);
    }
  }, [state.search]);

  // Input → URL, debounced.
  useEffect(() => {
    const q = search.trim();
    if (q === pushed.current) return;
    const t = setTimeout(() => {
      pushed.current = q;
      update({ q: q || null });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search, update]);

  const cols = showUser ? 8 : 7;
  const sortProps = { state, update };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            placeholder="Search descriptions…"
            aria-label="Search descriptions"
            className="pl-8"
            maxLength={200}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {data ? (
          <p className="text-sm text-muted-foreground tabular-nums">
            {data.total.toLocaleString()} {data.total === 1 ? 'entry' : 'entries'} ·{' '}
            {formatDuration(data.totalSeconds)}
          </p>
        ) : null}
      </div>

      {error ? (
        <ReportError error={error} />
      ) : !isLoading && data && data.total === 0 ? (
        <ReportEmptyState
          message={state.search ? `No entries match “${state.search}” in this range.` : undefined}
        />
      ) : (
        <>
          <Table className={cn('transition-opacity', isPlaceholderData && 'opacity-60')}>
            <TableHeader>
              <TableRow>
                <SortHeader field="date" label="Date" {...sortProps} />
                {showUser ? <SortHeader field="user" label="User" {...sortProps} /> : null}
                <SortHeader field="project" label="Project" {...sortProps} />
                <TableHead>Description</TableHead>
                <TableHead>Start</TableHead>
                <TableHead>End</TableHead>
                <SortHeader field="duration" label="Duration" className="text-right" {...sortProps} />
                <SortHeader field="billable" label="Billable" {...sortProps} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading || !data
                ? Array.from({ length: 8 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={cols}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : data.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap">{formatDateKey(r.entryDate)}</TableCell>
                      {showUser ? (
                        <TableCell>
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <UserAvatar name={r.userName} src={r.avatarUrl} className="size-6" />
                            {r.userName}
                          </span>
                        </TableCell>
                      ) : null}
                      <TableCell>
                        {r.projectId ? (
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <span
                              className="size-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: r.projectColor ?? undefined }}
                              aria-hidden
                            />
                            {r.projectName}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">No project</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <span className="line-clamp-2" title={r.description}>
                          {r.description || <span className="text-muted-foreground">—</span>}
                        </span>
                        {r.isIdle ? (
                          <Badge variant="outline" className="ml-1">
                            Idle
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="tabular-nums">{formatTime(r.startTime, timeZone)}</TableCell>
                      <TableCell className="tabular-nums">{formatTime(r.endTime, timeZone)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDuration(r.durationSeconds)}</TableCell>
                      <TableCell>{r.isBillable ? <Badge variant="secondary">Billable</Badge> : '—'}</TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
          {data ? (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPageChange={(p) => update({ page: p === 1 ? null : String(p) })}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
