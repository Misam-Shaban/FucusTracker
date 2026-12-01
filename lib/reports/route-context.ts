import 'server-only';

import type { NextRequest } from 'next/server';
import type { z } from 'zod';

import { BadRequestError } from '@/lib/errors';
import { getAllowedUserIds, getCurrentUser, type CurrentUser } from '@/lib/permissions';
import type { ReportScope } from '@/lib/queries/reports-time.queries';
import { resolveUserScope } from '@/lib/reports/scope';
import { searchParamsToObject } from '@/lib/validations/reports';
import { isValidTimeZone } from '@/lib/week';

/**
 * Shared prelude for /api/reports/time/* Route Handlers:
 * auth → Zod-parse query params (400 with the first issue's message) →
 * role-scope the `users` filter (disallowed IDs are silently dropped).
 */
export async function reportContext<S extends z.ZodType<{ users?: string[] }>>(
  req: NextRequest,
  schema: S,
): Promise<{ actor: CurrentUser; query: z.output<S>; scope: ReportScope; timeZone: string }> {
  const actor = await getCurrentUser();
  const parsed = schema.safeParse(searchParamsToObject(req.nextUrl.searchParams));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.length ? `${issue.path.join('.')}: ` : '';
    throw new BadRequestError(issue ? `${field}${issue.message}` : 'Invalid filters');
  }
  const query = parsed.data;
  const allowed = await getAllowedUserIds(actor);
  const scope = {
    organizationId: actor.organizationId,
    userIds: resolveUserScope(allowed, query.users),
  };
  // Display timezone for timestamps (§8): X-User-Timezone header, else the profile TZ.
  const headerTz = req.headers.get('x-user-timezone');
  const timeZone = headerTz && isValidTimeZone(headerTz) ? headerTz : actor.timezone;
  return { actor, query, scope, timeZone };
}
