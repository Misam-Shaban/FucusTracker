/** Return shape for every Server Action (see 01-architecture.md §7). */
export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string; code?: string; details?: unknown };
