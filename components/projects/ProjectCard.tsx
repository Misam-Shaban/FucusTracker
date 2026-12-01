import Link from 'next/link';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { UserAvatar } from '@/components/team/UserAvatar';
import type { ProjectListItem } from '@/types/team';

import { BudgetBar, ColorDot, ProjectStatusBadge } from './ProjectBadges';

const MAX_AVATARS = 5;

/** Card view: name, color dot, member avatars, hours. */
export function ProjectCard({ project }: { project: ProjectListItem }) {
  const extra = project.members.length - MAX_AVATARS;
  return (
    <Card className="transition-colors hover:bg-accent/40">
      <Link href={`/track/projects/${project.id}`} className="block h-full">
        <CardHeader className="space-y-2 pb-3">
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="flex min-w-0 items-center gap-2 text-base">
              <ColorDot color={project.color} />
              <span className="truncate">{project.name}</span>
            </CardTitle>
            <ProjectStatusBadge status={project.status} />
          </div>
          {project.code ? (
            <p className="font-mono text-xs text-muted-foreground">{project.code}</p>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <div className="flex -space-x-2">
              {project.members.slice(0, MAX_AVATARS).map((m) => (
                <UserAvatar
                  key={m.userId}
                  name={m.fullName}
                  src={m.avatarUrl}
                  className="size-7 border-2 border-background"
                />
              ))}
              {extra > 0 ? (
                <span className="flex size-7 items-center justify-center rounded-full border-2 border-background bg-muted text-[10px] font-medium">
                  +{extra}
                </span>
              ) : null}
              {project.members.length === 0 ? (
                <span className="text-xs text-muted-foreground">No members</span>
              ) : null}
            </div>
            <span className="tabular-nums text-muted-foreground">{project.totalHoursLogged}h logged</span>
          </div>
          {project.budgetHours ? (
            <BudgetBar logged={project.totalHoursLogged} budget={project.budgetHours} />
          ) : null}
        </CardContent>
      </Link>
    </Card>
  );
}
