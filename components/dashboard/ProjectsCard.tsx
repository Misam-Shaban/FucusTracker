import Link from 'next/link';

import { ColorDot } from '@/components/projects/ProjectBadges';
import type { ManagerDashboardData } from '@/types/dashboard';

import { EmptyHint } from './DashboardCard';

/** Active projects with the team's hours this week (top 6). */
export function ProjectsCard({ projects }: { projects: ManagerDashboardData['activeProjects'] }) {
  if (projects.length === 0) return <EmptyHint>No project hours logged by your team this week.</EmptyHint>;
  return (
    <ul className="space-y-2">
      {projects.map((p) => (
        <li key={p.id} className="flex items-center gap-2 text-sm">
          <ColorDot color={p.color} />
          <Link href={`/track/projects/${p.id}`} className="min-w-0 flex-1 truncate hover:underline">
            {p.name}
          </Link>
          <span className="tabular-nums text-muted-foreground">{p.hoursThisWeek.toFixed(1)}h</span>
        </li>
      ))}
    </ul>
  );
}
