/**
 * Client fetch helper for TanStack Query `queryFn`s (01-architecture.md §4, Pattern B).
 * Route Handlers respond `{ data }` on success and `{ error }` on failure.
 */
export async function fetchData<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return (body as { data: T }).data;
}
