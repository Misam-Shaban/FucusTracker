import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

/** Well-formed input that breaks a business rule (future date, timer already running). → 400 */
export class BadRequestError extends Error {
  readonly status = 400;
  constructor(message = 'Bad request') {
    super(message);
    this.name = 'BadRequestError';
  }
}

/** No Clerk session / no active organization. → 401 */
export class UnauthenticatedError extends Error {
  readonly status = 401;
  constructor(message = 'Unauthenticated') {
    super(message);
    this.name = 'UnauthenticatedError';
  }
}

/** Authenticated but not allowed (role, ownership, inactive user). → 403 */
export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message = 'Forbidden') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

/** Resource missing or outside the caller's org. → 404 */
export class NotFoundError extends Error {
  readonly status = 404;
  constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

/** Duplicate / state conflict (e.g. project code taken, already invited). → 409 */
export class ConflictError extends Error {
  readonly status = 409;
  /** Optional structured context for the client (e.g. the overlapping entry). */
  readonly details?: unknown;
  constructor(message = 'Conflict', details?: unknown) {
    super(message);
    this.name = 'ConflictError';
    this.details = details;
  }
}

/** Unique-violation from Postgres (race on a unique constraint). Drizzle wraps it in `cause`. */
export function isUniqueViolation(error: unknown): boolean {
  for (let e = error, depth = 0; e && typeof e === 'object' && depth < 3; depth++) {
    if ('code' in e && e.code === '23505') return true;
    e = 'cause' in e ? e.cause : undefined;
  }
  return false;
}

/** Map a thrown error to a JSON response for Route Handlers. */
export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: 'Validation failed', details: error.issues },
      { status: 400 },
    );
  }
  if (
    error instanceof BadRequestError ||
    error instanceof UnauthenticatedError ||
    error instanceof ForbiddenError ||
    error instanceof NotFoundError ||
    error instanceof ConflictError
  ) {
    const details = error instanceof ConflictError ? error.details : undefined;
    return NextResponse.json(
      details === undefined ? { error: error.message } : { error: error.message, details },
      { status: error.status },
    );
  }
  console.error(error);
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}
