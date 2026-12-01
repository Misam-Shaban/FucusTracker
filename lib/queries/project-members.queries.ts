import 'server-only';

import { and, eq } from 'drizzle-orm';

import { db, type DbExecutor } from '@/lib/db';
import { projectMembers, type ProjectMemberRole } from '@/lib/db/schema';

/** The user's role in a project, or null if not a member. */
export async function getProjectMemberRole(
  organizationId: string,
  projectId: string,
  userId: string,
  ex: DbExecutor = db,
): Promise<ProjectMemberRole | null> {
  const [row] = await ex
    .select({ role: projectMembers.roleInProject })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.organizationId, organizationId),
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.userId, userId),
      ),
    )
    .limit(1);
  return row?.role ?? null;
}
