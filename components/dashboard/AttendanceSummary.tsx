import type { AttendanceTodaySummary } from '@/types/dashboard';

/** Present / late / absent / off counts for today. */
export function AttendanceSummary({ summary: s }: { summary: AttendanceTodaySummary }) {
  if (s.total === 0) return <p className="py-2 text-sm text-muted-foreground">No team members assigned.</p>;
  const items = [
    { label: 'Present', value: s.present, dot: 'bg-emerald-500' },
    { label: 'Late', value: s.late, dot: 'bg-amber-500' },
    { label: 'Absent', value: s.absent, dot: 'bg-red-500' },
    { label: 'Off', value: s.off, dot: 'bg-muted-foreground/40' },
  ];
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-4 gap-2">
        {items.map((i) => (
          <div key={i.label}>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`size-1.5 rounded-full ${i.dot}`} aria-hidden />
              {i.label}
            </dt>
            <dd className="text-xl font-semibold tabular-nums">{i.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {s.present} of {s.total} clocked in today{s.late ? ` · ${s.late} late` : ''}
      </p>
    </div>
  );
}
