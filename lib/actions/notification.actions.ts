'use server';

import { runAction } from '@/lib/actions/result';
import { markAllNotificationsReadFor, markNotificationReadFor } from '@/lib/notifications';
import { getCurrentUser } from '@/lib/permissions';
import {
  markNotificationReadSchema,
  type MarkNotificationReadInput,
} from '@/lib/validations/notification';
import type { ActionResult } from '@/types';

/**
 * Notification Server Actions. Same logic as PATCH /api/notifications/:id/read
 * and POST /api/notifications/mark-all-read (see lib/notifications.ts).
 */

export async function markNotificationRead(
  input: MarkNotificationReadInput,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    const { id } = markNotificationReadSchema.parse(input);
    return markNotificationReadFor(actor, id);
  });
}

export async function markAllNotificationsRead(): Promise<ActionResult<{ updated: number }>> {
  return runAction(async () => {
    const actor = await getCurrentUser();
    return markAllNotificationsReadFor(actor);
  });
}
