import { handleApiError, jsonOk, readJson } from '@/lib/api';
import {
  createSessionToken,
  isAdminConfigured,
  SESSION_COOKIE,
  sessionCookieOptions,
  verifyCredentials,
} from '@/lib/auth';
import { ApiError } from '@/lib/errors';
import { clientIdentity, limitFor, rateLimit } from '@/lib/rate-limit';
import { loginSchema, parseOrThrow } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const identity = clientIdentity(request, 'login');
    const limit = rateLimit(identity.key, limitFor(identity, 'login'));
    if (!limit.allowed) {
      throw new ApiError('RATE_LIMITED', { retryAfterSeconds: limit.retryAfterSeconds });
    }

    if (!isAdminConfigured()) {
      throw new ApiError('SERVER_ERROR', {
        message:
          'Adminkontot är inte konfigurerat på servern. Sätt ADMIN_EMAIL, ADMIN_PASSWORD_HASH och SESSION_SECRET.',
      });
    }

    const { email, password } = parseOrThrow(loginSchema, await readJson(request));

    // One message for both wrong email and wrong password: never confirm which.
    if (!verifyCredentials(email, password)) {
      throw new ApiError('UNAUTHORIZED', { message: 'Fel e-post eller lösenord.' });
    }

    const token = createSessionToken();
    if (!token) throw new ApiError('SERVER_ERROR');

    const response = jsonOk({ ok: true });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
