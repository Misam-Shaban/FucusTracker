import { Badge } from '@/components/ui/badge';
import type { ProjectStatus } from '@/lib/db/schema';
import { cn } from '@/lib/utils';

const STATUS_STYLES: Record<ProjectStatus, string> = {
  active: 'text-emerald-700 dark:text-emerald-400',
  completed: 'text-sky-700 dark:text-sky-400',
  archived: 'text-muted-foreground',
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  archived: 'Archived',
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <Badge variant="outline" className={cn('font-medium', STATUS_STYLES[status])}>
      {PROJECT_STATUS_LABELS[status]}
    </Badge>
  );
}

export function ColorDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2.5 shrink-0 rounded-full', className)}
      style={{ backgroundColor: color }}
    />
  );
}

/** Budget progress: warning at 80%, red at 100% (modules/projects.md §8). */
export function BudgetBar({ logged, budget }: { logged: number; budget: number }) {
  const pct = budget > 0 ? (logged / budget) * 100 : 0;
  const tone = pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-amber-500' : 'bg-primary';
  return (
    <div className="space-y-1">
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Budget used"
      >
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <p className="text-xs tabular-nums text-muted-foreground">
        {logged}h of {budget}h ({Math.round(pct)}%)
      </p>
    </div>
  );
}
