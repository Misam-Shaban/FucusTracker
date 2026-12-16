import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

/**
 * Routes that do not require a Clerk session.
 * - Webhooks are verified by Svix signature inside the handler.
 * - Desktop Agent routes do their own auth: device tokens / API keys, or
 *   getCurrentUser() for the browser-facing ones (see 01-architecture.md, Pattern C).
 */
const isPublicRoute = createRouteMatcher([
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/api/webhooks(.*)',
  '/api/agent(.*)',
]);

/** Signed-in users without an active organization are sent here. */
const isOrgSelectionRoute = createRouteMatcher(['/select-org(.*)']);

const isApiRoute = createRouteMatcher(['/api(.*)']);

export default clerkMiddleware(async (auth, req) => {
  if (isPublicRoute(req)) return;

  const { userId, orgId, redirectToSignIn } = await auth();

  // 1. Authenticated?
  if (!userId) {
    if (isApiRoute(req)) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
    }
    return redirectToSignIn({ returnBackUrl: req.url });
  }

  // 2. Has an active organization?
  if (!orgId && !isOrgSelectionRoute(req)) {
    if (isApiRoute(req)) {
      return NextResponse.json({ error: 'No active organization' }, { status: 403 });
    }
    const selectOrg = new URL('/select-org', req.url);
    // Don't lose the device code on the way to connecting the Desktop Agent.
    if (req.nextUrl.pathname === '/desktop-login') {
      selectOrg.searchParams.set('next', `/desktop-login${req.nextUrl.search}`);
    }
    return NextResponse.redirect(selectOrg);
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
};
