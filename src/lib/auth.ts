/**
 * Admin authentication.
 *
 * No password or secret is ever written into source. The server reads three
 * environment variables:
 *
 *   ADMIN_EMAIL          — who may sign in
 *   ADMIN_PASSWORD_HASH  — scrypt hash produced by `npm run admin:hash`
 *   SESSION_SECRET       — HMAC key for the session cookie
 *
 * Sessions are stateless: a signed, expiring token in an httpOnly cookie. The
 * customer-facing site never imports this module, so nothing here reaches the
 * client bundle.
 */

import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'blendz_admin_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

/**
 * Hash format: `scrypt:<saltHex>:<hashHex>`.
 *
 * Colons, not dollar signs: Next.js runs .env files through variable
 * expansion, so a `$` inside a value is read as a reference and silently
 * eats the rest of the string.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password.normalize('NFKC'), salt, SCRYPT_KEYLEN, { ...SCRYPT_PARAMS });
  return `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts as [string, string, string];

  let expected: Buffer;
  try {
    expected = Buffer.from(hashHex, 'hex');
  } catch {
    return false;
  }
  if (expected.length !== SCRYPT_KEYLEN) return false;

  const actual = scryptSync(password.normalize('NFKC'), Buffer.from(saltHex, 'hex'), SCRYPT_KEYLEN, {
    ...SCRYPT_PARAMS,
  });
  return timingSafeEqual(actual, expected);
}

export type AuthConfig = { email: string; passwordHash: string; sessionSecret: string };

const HASH_SHAPE = /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/;

/** Is this a complete, well-formed hash rather than a truncated one? */
export function isValidPasswordHash(hash: string): boolean {
  return HASH_SHAPE.test(hash);
}

let warnedAboutHash = false;

/** Returns null (rather than throwing) when the admin has not been configured yet. */
export function getAuthConfig(): AuthConfig | null {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const passwordHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const sessionSecret = process.env.SESSION_SECRET?.trim();

  if (!email || !passwordHash || !sessionSecret || sessionSecret.length < 16) return null;

  // A malformed hash would otherwise show up as a mysterious "wrong password".
  // Say what is wrong, once, where the operator will see it.
  if (!isValidPasswordHash(passwordHash)) {
    if (!warnedAboutHash) {
      warnedAboutHash = true;
      console.error(
        '[auth] ADMIN_PASSWORD_HASH is malformed. Expected scrypt:<32 hex>:<128 hex> — ' +
          'regenerate it with `npm run admin:hash -- "your-password"` and paste the whole line.',
      );
    }
    return null;
  }

  return { email, passwordHash, sessionSecret };
}

export function isAdminConfigured(): boolean {
  return getAuthConfig() !== null;
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Still burn a comparison so length alone is not a timing signal.
    timingSafeEqual(bufA, bufA);
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export function verifyCredentials(email: string, password: string): boolean {
  const config = getAuthConfig();
  if (!config) return false;
  const emailMatches = constantTimeEquals(email.trim().toLowerCase(), config.email);
  // Always run the KDF so a wrong email is not measurably faster than a wrong password.
  const passwordMatches = verifyPassword(password, config.passwordHash);
  return emailMatches && passwordMatches;
}

/* ------------------------------------------------------------------ */
/* Session tokens                                                      */
/* ------------------------------------------------------------------ */

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSessionToken(options: { now?: number } = {}): string | null {
  const config = getAuthConfig();
  if (!config) return null;
  const issuedAt = Math.floor((options.now ?? Date.now()) / 1000);
  const payload = base64url(
    JSON.stringify({ sub: config.email, iat: issuedAt, exp: issuedAt + SESSION_MAX_AGE_SECONDS }),
  );
  return `${payload}.${sign(payload, config.sessionSecret)}`;
}

export type SessionClaims = { sub: string; iat: number; exp: number };

export function verifySessionToken(
  token: string | undefined | null,
  options: { now?: number } = {},
): SessionClaims | null {
  const config = getAuthConfig();
  if (!config || !token) return null;

  const separator = token.lastIndexOf('.');
  if (separator <= 0) return null;
  const payload = token.slice(0, separator);
  const signature = token.slice(separator + 1);

  if (!constantTimeEquals(signature, sign(payload, config.sessionSecret))) return null;

  let claims: SessionClaims;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionClaims;
  } catch {
    return null;
  }

  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  if (typeof claims.exp !== 'number' || claims.exp <= nowSeconds) return null;
  // A session issued for a different admin address is not valid for this one.
  if (claims.sub !== config.email) return null;

  return claims;
}

export function sessionCookieOptions(maxAge: number = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}
