import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * Route-level loading skeletons (`loading.tsx`). Each mirrors its page's real
 * layout — title block, toolbar, table/grid — so content doesn't jump on load.
 */

export function PageHeaderSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-full max-w-md" />
    </div>
  );
}

export function TabsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="flex gap-2 border-b pb-2" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-7 w-24" />
      ))}
    </div>
  );
}

export function ToolbarSkeleton({ controls = 3 }: { controls?: number }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center" aria-hidden>
      <Skeleton className="h-9 w-full sm:max-w-xs" />
      {Array.from({ length: controls - 1 }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full sm:w-36" />
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border" aria-hidden>
      <div className="flex gap-4 border-b bg-muted/40 px-4 py-3">
        {Array.from({ length: cols }, (_, i) => (
          <Skeleton key={i} className={cn('h-4', i === 0 ? 'w-40' : 'hidden flex-1 sm:block')} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-4 border-b px-4 py-3 last:border-0">
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} className={cn('h-4', c === 0 ? 'w-40' : 'hidden flex-1 sm:block')} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Rows inside an existing <TableBody> (client-side TanStack Query loading). */
export function TableRowsSkeleton({ rows = 5, cols }: { rows?: number; cols: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className="border-b" aria-hidden>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c} className="p-3">
              <Skeleton className={cn('h-4', c === 0 ? 'w-32' : 'w-full max-w-24')} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function CardSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <Card className={className} aria-hidden>
      <CardHeader className="space-y-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-48" />
      </CardHeader>
      <CardContent className="space-y-3">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </CardContent>
    </Card>
  );
}

function Loading({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={cn('space-y-6', className)}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Header + filters + table: Users, Projects, Approvals, Away Time. */
export function TablePageSkeleton({ label = 'Loading…', tabs, cols = 5 }: { label?: string; tabs?: number; cols?: number }) {
  return (
    <Loading label={label}>
      <PageHeaderSkeleton />
      {tabs ? <TabsSkeleton count={tabs} /> : null}
      <ToolbarSkeleton />
      <TableSkeleton cols={cols} />
    </Loading>
  );
}

export function DashboardSkeleton() {
  return (
    <Loading label="Loading dashboard…">
      <Card aria-hidden>
        <CardContent className="flex items-center justify-between gap-4 p-6">
          <div className="space-y-2">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-40" />
          </div>
          <Skeleton className="hidden h-10 w-28 sm:block" />
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <CardSkeleton key={i} lines={2} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <CardSkeleton lines={5} className="lg:col-span-2" />
        <CardSkeleton lines={5} />
      </div>
    </Loading>
  );
}

/** Week grid: toolbar + 7-day table + totals. */
export function TimesheetSkeleton() {
  return (
    <Loading label="Loading timesheet…">
      <PageHeaderSkeleton />
      <div className="flex flex-wrap items-center justify-between gap-2" aria-hidden>
        <div className="flex gap-2">
          <Skeleton className="size-9" />
          <Skeleton className="h-9 w-44" />
          <Skeleton className="size-9" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>
      <TableSkeleton rows={5} cols={9} />
    </Loading>
  );
}

/** Reports: date range + filters + tabs + summary cards + table. */
export function ReportSkeleton({ label = 'Loading report…' }: { label?: string }) {
  return (
    <Loading label={label}>
      <PageHeaderSkeleton />
      <ToolbarSkeleton controls={4} />
      <TabsSkeleton count={3} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <TableSkeleton cols={5} />
    </Loading>
  );
}

export function CalendarSkeleton() {
  return (
    <Loading label="Loading attendance…">
      <PageHeaderSkeleton />
      <TabsSkeleton count={3} />
      <div className="flex items-center justify-between gap-2" aria-hidden>
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-9 w-40" />
      </div>
      <div className="grid grid-cols-7 gap-1 rounded-lg border p-2" aria-hidden>
        {Array.from({ length: 35 }, (_, i) => (
          <Skeleton key={i} className="h-16 sm:h-20" />
        ))}
      </div>
    </Loading>
  );
}

export function TimeClockSkeleton() {
  return (
    <Loading label="Loading time clock…">
      <PageHeaderSkeleton />
      <TabsSkeleton count={3} />
      <Card className="mx-auto max-w-md" aria-hidden>
        <CardContent className="flex flex-col items-center gap-4 p-8">
          <Skeleton className="h-12 w-48" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-12 w-full" />
        </CardContent>
      </Card>
    </Loading>
  );
}

/** Settings forms: optional tabs + one or more form cards. */
export function FormPageSkeleton({ label = 'Loading settings…', tabs, cards = 1 }: { label?: string; tabs?: number; cards?: number }) {
  return (
    <Loading label={label}>
      <PageHeaderSkeleton />
      {tabs ? <TabsSkeleton count={tabs} /> : null}
      <div className="grid max-w-3xl gap-6">
        {Array.from({ length: cards }, (_, i) => (
          <CardSkeleton key={i} lines={4} />
        ))}
      </div>
    </Loading>
  );
}

/** Detail pages (user, project): header with avatar/badges + side-by-side cards. */
export function DetailPageSkeleton({ label = 'Loading…' }: { label?: string }) {
  return (
    <Loading label={label}>
      <Skeleton className="h-4 w-24" aria-hidden />
      <div className="flex items-center gap-4" aria-hidden>
        <Skeleton className="size-14 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-64" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <CardSkeleton lines={5} className="lg:col-span-2" />
        <CardSkeleton lines={4} />
      </div>
    </Loading>
  );
}

/** Stacked list (notifications, day entries). */
export function ListPageSkeleton({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <Loading label={label} className={className}>
      <PageHeaderSkeleton />
      <Card className="divide-y" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-start gap-3 p-4">
            <Skeleton className="size-8 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </Card>
    </Loading>
  );
}
