import 'server-only';

import { and, eq } from 'drizzle-orm';

import type { DbExecutor } from '@/lib/db';
import { tasks, type User } from '@/lib/db/schema';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/lib/errors';
import { canEditEntriesOf } from '@/lib/permissions';
import { getProjectMemberRole } from '@/lib/queries/project-members.queries';
import { getProjectInOrg } from '@/lib/queries/projects.queries';
import { findOverlappingEntry, getWeekStatus } from '@/lib/queries/timesheet.queries';
import { TIME_FORMAT } from '@/lib/time';
import type { EntryTiming } from '@/lib/timesheet';
import { formatInTZ } from '@/lib/week';

/**
 * Guards shared by the TimeSheet Server Actions. Kept out of the 'use server'
 * modules on purpose: every export there becomes a public endpoint.
 */

/** Throws ForbiddenError unless `actor` may change `owner`'s entries in `weekStart`. */
export async function assertWeekEditable(
  ex: DbExecutor,
  actor: User,
  ownerId: string,
  weekStart: string,
): Promise<void> {
  const status = await getWeekStatus(actor.organizationId, ownerId, weekStart, ex);
  if (await canEditEntriesOf(actor, ownerId, status)) return;
  throw new ForbiddenError(
    status === 'draft' || status === 'rejected'
      ? 'You cannot edit these entries'
      : `This week is ${status}. Ask your manager to unlock it before making changes.`,
  );
}

/**
 * The project must be in the org, active (unless it's the entry's current
 * project) and visible to the owner (employees: members only). The task, if
 * any, must belong to that project.
 */
export async function assertProjectUsable(
  ex: DbExecutor,
  owner: User,
  projectId: string | null,
  taskId: string | null,
  currentProjectId: string | null = null,
): Promise<{ isBillableDefault: boolean } | null> {
  if (!projectId) {
    if (taskId) throw new BadRequestError('A task requires a project');
    return null;
  }
  const project = await getProjectInOrg(owner.organizationId, projectId);
  if (!project) throw new NotFoundError('Project not found');
  if (project.status !== 'active' && project.id !== currentProjectId) {
    throw new BadRequestError(`Project "${project.name}" is ${project.status}`);
  }
  if (owner.role === 'employee') {
    const role = await getProjectMemberRole(owner.organizationId, project.id, owner.id, ex);
    if (!role) throw new ForbiddenError('You are not a member of this project');
  }
  if (taskId) {
    const [task] = await ex
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.organizationId, owner.organizationId),
          eq(tasks.id, taskId),
          eq(tasks.projectId, project.id),
        ),
      )
      .limit(1);
    if (!task) throw new NotFoundError('Task not found in this project');
  }
  return { isBillableDefault: project.isBillableDefault };
}

/** 409 with the conflicting entry's details if `timing` overlaps another entry of the owner. */
export async function assertNoOverlap(
  ex: DbExecutor,
  owner: User,
  entryDate: string,
  timing: Pick<EntryTiming, 'startTime' | 'endTime'>,
  excludeId?: string,
): Promise<void> {
  if (!timing.startTime || !timing.endTime) return;
  const hit = await findOverlappingEntry(
    ex,
    owner.organizationId,
    owner.id,
    entryDate,
    { start: timing.startTime, end: timing.endTime },
    excludeId,
  );
  if (!hit?.startTime) return;
  const fmt = (d: Date) => formatInTZ(d, owner.timezone, TIME_FORMAT);
  const range = `${fmt(hit.startTime)}–${hit.endTime ? fmt(hit.endTime) : 'now (running timer)'}`;
  throw new ConflictError(`Overlaps an existing entry on ${hit.entryDate} (${range})`, {
    conflictingEntryId: hit.id,
    entryDate: hit.entryDate,
    startTime: hit.startTime.toISOString(),
    endTime: hit.endTime?.toISOString() ?? null,
  });
}

