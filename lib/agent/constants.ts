/** Client-safe copies of schema enums (avoid pulling drizzle into the browser bundle). */
import type { ProductivityType } from '@/lib/db/schema/activities';

export const PRODUCTIVITY_TYPES_LIST = [
  'productive',
  'neutral',
  'unproductive',
] as const satisfies readonly ProductivityType[];

export const PRODUCTIVITY_LABELS: Record<ProductivityType | 'uncategorized', string> = {
  productive: 'Productive',
  neutral: 'Neutral',
  unproductive: 'Unproductive',
  uncategorized: 'Uncategorized',
};
