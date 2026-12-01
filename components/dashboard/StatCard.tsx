import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Number + label (+ hint / trend line). Optional link makes the whole tile clickable. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  href,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  href?: string;
  tone?: 'default' | 'attention';
}) {
  const body = (
    <Card
      className={cn(
        'h-full p-4 transition-colors',
        href && 'hover:bg-muted/40',
        tone === 'attention' && 'border-amber-300 dark:border-amber-800',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon ? <Icon className="size-4 text-muted-foreground" aria-hidden /> : null}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  );
  return href ? (
    <Link href={href} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {body}
    </Link>
  ) : (
    body
  );
}

export function StatCardSkeleton() {
  return (
    <Card className="space-y-3 p-4" aria-busy>
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-7 w-1/3" />
      <Skeleton className="h-3 w-2/3" />
    </Card>
  );
}
