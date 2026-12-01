import 'server-only';

import { ZodError } from 'zod';

import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from '@/lib/errors';
import type { ActionResult } from '@/types';

/**
 * Server Action plumbing (01-architecture.md §7). Not a 'use server' module —
 * those may only export async actions.
 */

export function ok<T>(data: T): ActionResult<T> {
  return { success: true, data };
}

/** Map a thrown error to a failed ActionResult. Unknown errors are logged, not leaked. */
export function toActionError(error: unknown): ActionResult<never> {
  if (error instanceof ZodError) {
    return { success: false, error: 'Validation failed', code: 'VALIDATION', details: error.issues };
  }
  if (error instanceof BadRequestError) {
    return { success: false, error: error.message, code: 'BAD_REQUEST' };
  }
  if (error instanceof UnauthenticatedError) {
    return { success: false, error: error.message, code: 'UNAUTHENTICATED' };
  }
  if (error instanceof ForbiddenError) {
    return { success: false, error: error.message, code: 'FORBIDDEN' };
  }
  if (error instanceof NotFoundError) {
    return { success: false, error: error.message, code: 'NOT_FOUND' };
  }
  if (error instanceof ConflictError) {
    return error.details === undefined
      ? { success: false, error: error.message, code: 'CONFLICT' }
      : { success: false, error: error.message, code: 'CONFLICT', details: error.details };
  }
  console.error(error);
  return { success: false, error: 'Something went wrong. Please try again.', code: 'INTERNAL' };
}

/** Run an action body and convert thrown errors into an ActionResult. */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await fn());
  } catch (error) {
    return toActionError(error);
  }
}
