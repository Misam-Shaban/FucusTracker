import { z } from 'zod';

/** Notifications validation (in-app notification center). */

export const NOTIFICATIONS_PAGE_SIZE = 20;
export const NOTIFICATIONS_MAX_PAGE_SIZE = 50;

/** Query params arrive as strings: "true"/"1" → true. */
const boolParam = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

export const notificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(NOTIFICATIONS_MAX_PAGE_SIZE)
    .default(NOTIFICATIONS_PAGE_SIZE),
  unreadOnly: boolParam,
});
export type NotificationsQuery = z.output<typeof notificationsQuerySchema>;

export const markNotificationReadSchema = z.object({ id: z.string().uuid() });
export type MarkNotificationReadInput = z.input<typeof markNotificationReadSchema>;
