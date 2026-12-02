import { clerkSetup } from '@clerk/testing/playwright';

import { requireEnv } from './support/env';

/**
 * Playwright globalSetup: fetch a Clerk Testing Token (bypasses bot protection
 * on the dev instance). Runs in the main process, so the env vars it sets
 * (CLERK_FAPI, CLERK_TESTING_TOKEN) reach every worker.
 */
export default async function globalSetup() {
  process.env.CLERK_PUBLISHABLE_KEY ??= requireEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY');
  requireEnv('CLERK_SECRET_KEY');
  await clerkSetup();
}
