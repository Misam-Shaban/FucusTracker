import type { NextRequest } from 'next/server';

import { BadRequestError } from '@/lib/errors';

/** Public base URL of the app, without a trailing slash (falls back to the request's origin). */
export function siteUrl(req: NextRequest): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin).replace(/\/+$/, '');
}

/** JSON body; an empty body counts as `{}`. */
export async function readJsonBody(req: Request): Promise<unknown> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new BadRequestError('Body must be valid JSON');
  }
}
