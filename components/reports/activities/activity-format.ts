import type { ProductivityKey } from '@/types/activities';

export { PRODUCTIVITY_LABELS } from '@/lib/agent/constants';

/** Fixed productivity colours: good / middling / bad / unknown. */
export const PRODUCTIVITY_COLORS: Record<ProductivityKey, string> = {
  productive: '#16a34a',
  neutral: '#d97706',
  unproductive: '#dc2626',
  uncategorized: '#94a3b8',
};

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
