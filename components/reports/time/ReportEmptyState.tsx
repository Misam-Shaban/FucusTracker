import { SearchX } from 'lucide-react';

/** Friendly empty state for any time sub-report. */
export function ReportEmptyState({
  message = 'No entries found in this range. Try widening the range.',
}: {
  message?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-12 text-center">
      <SearchX className="size-8 text-muted-foreground" aria-hidden />
      <p className="text-sm font-medium">{message}</p>
      <p className="text-xs text-muted-foreground">
        Adjust the date range or clear some filters to see more.
      </p>
    </div>
  );
}

export function ReportError({ error }: { error: Error }) {
  return (
    <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
      {error.message}
    </div>
  );
}
