'use server';

import { and, eq, inArray, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

import { runAction } from '@/lib/actions/result';
import { db, type DbExecutor } from '@/lib/db';
import { projectMembers, projects, users, type Project, type User } from '@/lib/db/schema';
import { ConflictError, ForbiddenError, isUniqueViolation, NotFoundError } from '@/lib/errors';
import { createNotifications } from '@/lib/notifications';
import { canEditProject, getCurrentUser, requireRole } from '@/lib/permissions';
import { getProjectInOrg } from '@/lib/queries/projects.queries';
import {
  addMemberSchema,
  projectIdSchema,
  projectSchema,
  updateProjectSchema,
  type AddMemberInput,
  type ProjectInput,
  type UpdateProjectInput,
} from '@/lib/validations/project';
import { userIdSchema } from '@/lib/validations/user';
import type { ActionResult } from '@/types';

/** Projects mutations (modules/projects.md §8). */

function revalidateProjectPages(projectId?: string) {
  revalidatePath('/track/projects');
  if (projectId) revalidatePath(`/track/projects/${projectId}`);
}

async function requireEditableProject(actor: User, projectId: string): Promise<Project> {
  const project = await getProjectInOrg(actor.organizationId, projectIdSchema.parse(projectId));
  if (!project) throw new NotFoundError('Project not found');
  if (!(await canEditProject(actor, project))) throw new ForbiddenError();
  return project;
}

async function assertCodeAvailable(
  ex: DbExecutor,
  organizationId: string,
  code: string,
  exceptProjectId?: string,
) {
  const [row] = await ex
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.organizationId, organizationId),
        eq(projects.code, code),
        exceptProjectId ? ne(projects.id, exceptProjectId) : undefined,
      ),
    )
    .limit(1);
  if (row) throw new ConflictError(`Project code "${code}" is already in use`);
}

/** Throws unless every id is an active user in the org. */
async function assertActiveUsers(ex: DbExecutor, organizationId: string, ids: string[]) {
  if (ids.length === 0) return;
  const rows = await ex
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.organizationId, organizationId),
        inArray(users.id, ids),
        eq(users.isActive, true),
      ),
    );
  if (rows.length !== new Set(ids).size) {
    throw new ForbiddenError('Members must be active users in your organization');
  }
}

/** `project_member_added` → each newly added user (never the actor themselves). */
async function notifyMembersAdded(
  ex: DbExecutor,
  actor: User,
  project: Pick<Project, 'id' | 'name'>,
  userIds: readonly string[],
): Promise<void> {
  await createNotifications(
    {
      organizationId: actor.organizationId,
      actorId: actor.id,
      type: 'project_member_added',
      title: `You were added to ${project.name}`,
      body: `Added by ${actor.fullName ?? actor.email}`,
      link: `/track/projects/${project.id}`,
      metadata: { projectId: project.id },
    },
    userIds,
    ex,
  );
}

export async function createProject(input: ProjectInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    requireRole(actor, ['admin', 'manager']);
    const { memberIds = [], ...data } = projectSchema.parse(input);
    const others = [...new Set(memberIds)].filter((id) => id !== actor.id);

    try {
      const id = await db.transaction(async (tx) => {
        if (data.code) await assertCodeAvailable(tx, actor.organizationId, data.code);
        await assertActiveUsers(tx, actor.organizationId, others);

        const [project] = await tx
          .insert(projects)
          .values({ ...data, organizationId: actor.organizationId, createdBy: actor.id })
          .returning({ id: projects.id });
        if (!project) throw new Error('Failed to create project');

        // Creator is always a lead; selected users join as members.
        await tx.insert(projectMembers).values([
          {
            organizationId: actor.organizationId,
            projectId: project.id,
            userId: actor.id,
            roleInProject: 'lead' as const,
          },
          ...others.map((userId) => ({
            organizationId: actor.organizationId,
            projectId: project.id,
            userId,
            roleInProject: 'member' as const,
          })),
        ]);
        await notifyMembersAdded(tx, actor, { id: project.id, name: data.name }, others);
        return project.id;
      });
      revalidateProjectPages(id);
      return { id };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('Project code is already in use');
      throw error;
    }
  });
}

export async function updateProject(
  projectId: string,
  input: UpdateProjectInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const project = await requireEditableProject(actor, projectId);
    const data = updateProjectSchema.parse(input);
    if (Object.keys(data).length === 0) return { id: project.id };

    try {
      await db.transaction(async (tx) => {
        if (data.code && data.code !== project.code) {
          await assertCodeAvailable(tx, actor.organizationId, data.code, project.id);
        }
        await tx
          .update(projects)
          .set(data)
          .where(and(eq(projects.organizationId, actor.organizationId), eq(projects.id, project.id)));
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('Project code is already in use');
      throw error;
    }
    revalidateProjectPages(project.id);
    return { id: project.id };
  });
}

/** Soft delete: status → archived. Existing time entries are untouched. */
export async function archiveProject(projectId: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const project = await requireEditableProject(actor, projectId);
    await db
      .update(projects)
      .set({ status: 'archived' })
      .where(and(eq(projects.organizationId, actor.organizationId), eq(projects.id, project.id)));
    revalidateProjectPages(project.id);
    return { id: project.id };
  });
}

/** Add a member, or change an existing member's role (upsert). */
export async function addMember(
  projectId: string,
  input: AddMemberInput,
): Promise<ActionResult<{ projectId: string; userId: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const project = await requireEditableProject(actor, projectId);
    const data = addMemberSchema.parse(input);
    await assertActiveUsers(db, actor.organizationId, [data.userId]);

    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ userId: projectMembers.userId })
        .from(projectMembers)
        .where(
          and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, data.userId)),
        )
        .limit(1);
      await tx
        .insert(projectMembers)
        .values({
          organizationId: actor.organizationId,
          projectId: project.id,
          userId: data.userId,
          roleInProject: data.roleInProject,
        })
        .onConflictDoUpdate({
          target: [projectMembers.projectId, projectMembers.userId],
          set: { roleInProject: data.roleInProject },
        });
      // Only a genuinely new member is notified — a role change is not "added".
      if (!existing) await notifyMembersAdded(tx, actor, project, [data.userId]);
    });
    revalidateProjectPages(project.id);
    return { projectId: project.id, userId: data.userId };
  });
}

/** Remove a member. Their past time entries are kept. */
export async function removeMember(
  projectId: string,
  userId: string,
): Promise<ActionResult<{ projectId: string; userId: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const project = await requireEditableProject(actor, projectId);
    const memberId = userIdSchema.parse(userId);

    await db
      .delete(projectMembers)
      .where(
        and(
          eq(projectMembers.organizationId, actor.organizationId),
          eq(projectMembers.projectId, project.id),
          eq(projectMembers.userId, memberId),
        ),
      );
    revalidateProjectPages(project.id);
    return { projectId: project.id, userId: memberId };
  });
}
