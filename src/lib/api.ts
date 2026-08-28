/**
 * Shared plumbing for route handlers: JSON responses, error mapping and the
 * admin guard. Keeping it here means every endpoint fails the same way.
 */

import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { ApiError, isApiError } from '@/lib/errors';

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' } as const;

export function jsonOk<T>(data: T, init: ResponseInit = {}): NextResponse {
  return NextResponse.json(data, {
    ...init,
    headers: { ...NO_STORE, ...(init.headers ?? {}) },
  });
}

/**
 * Maps a thrown value to a response. Known ApiErrors keep their specific
 * message; anything else becomes a generic 500 and is logged server-side, so
 * internal details never reach the client.
 */
export function handleApiError(error: unknown): NextResponse {
  if (isApiError(error)) {
    const headers: Record<string, string> = { ...NO_STORE };
    // The real wait, not a fixed guess: the booking window is ten minutes and
    // login fifteen, so "60" told the caller to come back far too early.
    if (error.retryAfterSeconds !== undefined) {
      headers['Retry-After'] = String(Math.max(1, Math.ceil(error.retryAfterSeconds)));
    }
    return NextResponse.json(error.toBody(), { status: error.status, headers });
  }

  console.error('[api] unhandled error', error);
  const fallback = new ApiError('SERVER_ERROR');
  return NextResponse.json(fallback.toBody(), { status: fallback.status, headers: { ...NO_STORE } });
}

/** Reads and verifies the admin session, or throws UNAUTHORIZED. */
export async function requireAdmin(): Promise<{ email: string }> {
  const store = await cookies();
  const claims = verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!claims) throw new ApiError('UNAUTHORIZED');
  return { email: claims.sub };
}

/** Non-throwing variant for pages that render a login screen instead. */
export async function getAdminSession(): Promise<{ email: string } | null> {
  const store = await cookies();
  const claims = verifySessionToken(store.get(SESSION_COOKIE)?.value);
  return claims ? { email: claims.sub } : null;
}

/** Parses a JSON body, turning malformed input into a clean validation error. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError('VALIDATION_FAILED', { message: 'Kunde inte läsa förfrågan.' });
  }
}
