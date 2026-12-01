'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * A dashboard widget bound to the page's query: per-card skeleton while
 * loading, per-card error with Retry, otherwise `children(data)`.
 */
export function DashboardCard<T>({
  title,
  icon: Icon,
  action,
  query,
  skeletonHeight = 'h-24',
  className,
  contentClassName,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  action?: (data: T) => ReactNode;
  query: UseQueryResult<T>;
  skeletonHeight?: string;
  className?: string;
  contentClassName?: string;
  children: (data: T) => ReactNode;
}) {
  const { data } = query;
  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          {Icon ? <Icon className="size-4 text-muted-foreground" aria-hidden /> : null}
          {title}
        </CardTitle>
        {data !== undefined && action ? action(data) : null}
      </CardHeader>
      <CardContent className={cn('flex-1 p-4 pt-2', contentClassName)}>
        {data !== undefined ? (
          children(data)
        ) : query.isError ? (
          <CardError error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <div className="space-y-2" aria-busy aria-label="Loading">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className={cn('w-full', skeletonHeight)} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function CardError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="space-y-2 text-sm" role="alert">
      <p className="text-destructive">
        {error instanceof Error ? error.message : 'Could not load this card.'}
      </p>
      <Button size="sm" variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

/** Muted one-liner for empty states. */
export function EmptyHint({ children }: { children: ReactNode }) {
  return <p className="py-4 text-center text-sm text-muted-foreground">{children}</p>;
}
