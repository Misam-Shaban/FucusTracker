/**
 * Report user scoping (modules/reports-time.md §6). Pure — no DB.
 *
 * The requested `users` filter is intersected with the viewer's allowed IDs.
 * IDs outside the allowed list are silently dropped. If the client asked for
 * specific users and none survive, the result is EMPTY (never "everyone"),
 * so a tampered filter can only narrow, never widen, what is returned.
 */
export function resolveUserScope(
  allowedUserIds: readonly string[],
  requested: readonly string[] | undefined,
): string[] {
  if (!requested || requested.length === 0) return [...allowedUserIds];
  const allowed = new Set(allowedUserIds);
  return requested.filter((id) => allowed.has(id));
}
