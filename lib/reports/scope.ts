/**
 * Report user scoping (modules/reports-time.md §6, §9). Pure — no DB.
 *
 * The requested `users` filter is intersected with the viewer's allowed IDs;
 * IDs outside the allowed list are silently dropped. Dropping them leaves the
 * filter as if those IDs were never sent, so when none survive the result is
 * the viewer's full allowed list (an employee: only themselves). The result is
 * always a subset of `allowedUserIds`, so a tampered filter can never reveal
 * anyone the viewer is not allowed to see.
 */
export function resolveUserScope(
  allowedUserIds: readonly string[],
  requested: readonly string[] | undefined,
): string[] {
  const allowed = new Set(allowedUserIds);
  const kept = (requested ?? []).filter((id) => allowed.has(id));
  return kept.length > 0 ? kept : [...allowedUserIds];
}
