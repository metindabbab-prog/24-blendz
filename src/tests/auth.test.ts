import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createSessionToken,
  hashPassword,
  isAdminConfigured,
  isValidPasswordHash,
  SESSION_MAX_AGE_SECONDS,
  verifyCredentials,
  verifySessionToken,
} from '@/lib/auth';
import {
  __resetRateLimits,
  clientIdentity,
  consume,
  limitFor,
  LIMITS,
  peekLimit,
  rateLimit,
  SHARED_LIMITS,
} from '@/lib/rate-limit';
import { buildIcs } from '@/lib/ics';
import type { Booking } from '@/lib/types';

const PASSWORD = 'ett-riktigt-langt-losenord-123';
const EMAIL = 'alizakariaa5566@gmail.com';

const originalEnv = { ...process.env };

beforeEach(() => {
  process.env.ADMIN_EMAIL = EMAIL;
  process.env.ADMIN_PASSWORD_HASH = hashPassword(PASSWORD);
  process.env.SESSION_SECRET = 'a-session-secret-of-sufficient-length';
});

afterEach(() => {
  process.env = { ...originalEnv };
  __resetRateLimits();
});

describe('admin credentials', () => {
  it('reports configuration state honestly', () => {
    expect(isAdminConfigured()).toBe(true);
    delete process.env.ADMIN_PASSWORD_HASH;
    expect(isAdminConfigured()).toBe(false);
  });

  it('refuses a session secret that is too short to be safe', () => {
    process.env.SESSION_SECRET = 'short';
    expect(isAdminConfigured()).toBe(false);
  });

  it('accepts the right credentials', () => {
    expect(verifyCredentials(EMAIL, PASSWORD)).toBe(true);
    expect(verifyCredentials(EMAIL.toUpperCase(), PASSWORD)).toBe(true);
    expect(verifyCredentials(`  ${EMAIL}  `, PASSWORD)).toBe(true);
  });

  it('rejects a wrong password, a wrong email, and empty input', () => {
    expect(verifyCredentials(EMAIL, 'fel-losenord')).toBe(false);
    expect(verifyCredentials('someone@else.com', PASSWORD)).toBe(false);
    expect(verifyCredentials('', '')).toBe(false);
  });

  it('produces a different hash every time for the same password', () => {
    expect(hashPassword(PASSWORD)).not.toBe(hashPassword(PASSWORD));
  });

  it('produces a hash that survives .env variable expansion', () => {
    // Next.js expands `$NAME` inside .env values, so a dollar-separated hash is
    // silently truncated to "scrypt" and every login fails with a misleading
    // "wrong password". The separator must stay expansion-safe.
    const hash = hashPassword(PASSWORD);
    expect(hash).not.toContain('$');
    expect(hash.startsWith('scrypt:')).toBe(true);
    expect(isValidPasswordHash(hash)).toBe(true);
  });

  it('refuses a malformed or truncated hash instead of failing silently', () => {
    expect(isValidPasswordHash('scrypt')).toBe(false);
    expect(isValidPasswordHash('scrypt:abc:def')).toBe(false);
    expect(isValidPasswordHash(`scrypt$${'a'.repeat(32)}$${'b'.repeat(128)}`)).toBe(false);

    process.env.ADMIN_PASSWORD_HASH = 'scrypt';
    expect(isAdminConfigured()).toBe(false);
    expect(verifyCredentials(EMAIL, PASSWORD)).toBe(false);
  });

  it('never authenticates when the admin is unconfigured', () => {
    delete process.env.ADMIN_PASSWORD_HASH;
    expect(verifyCredentials(EMAIL, PASSWORD)).toBe(false);
  });
});

describe('session tokens', () => {
  it('round-trips a freshly issued token', () => {
    const token = createSessionToken();
    expect(token).toBeTruthy();
    expect(verifySessionToken(token)?.sub).toBe(EMAIL);
  });

  it('rejects a tampered payload', () => {
    const token = createSessionToken()!;
    const [payload, signature] = token.split('.') as [string, string];
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: EMAIL, iat: 0, exp: 9_999_999_999 }),
    ).toString('base64url');

    expect(verifySessionToken(`${forgedPayload}.${signature}`)).toBeNull();
    expect(verifySessionToken(`${payload}.deadbeef`)).toBeNull();
    expect(verifySessionToken('garbage')).toBeNull();
    expect(verifySessionToken(undefined)).toBeNull();
  });

  it('rejects a token signed with a different secret', () => {
    const token = createSessionToken()!;
    process.env.SESSION_SECRET = 'a-completely-different-secret-value';
    expect(verifySessionToken(token)).toBeNull();
  });

  it('rejects an expired token', () => {
    const issuedAt = Date.now();
    const token = createSessionToken({ now: issuedAt })!;
    const afterExpiry = issuedAt + (SESSION_MAX_AGE_SECONDS + 60) * 1000;
    expect(verifySessionToken(token, { now: afterExpiry })).toBeNull();
    expect(verifySessionToken(token, { now: issuedAt + 1000 })).not.toBeNull();
  });

  it('rejects a token issued for a different admin address', () => {
    const token = createSessionToken()!;
    process.env.ADMIN_EMAIL = 'someone@else.com';
    expect(verifySessionToken(token)).toBeNull();
  });
});

describe('rate limiting', () => {
  it('allows up to the limit and then blocks', () => {
    const key = 'test:login';
    for (let i = 0; i < LIMITS.login.limit; i += 1) {
      expect(rateLimit(key, LIMITS.login).allowed, `attempt ${i + 1}`).toBe(true);
    }
    const blocked = rateLimit(key, LIMITS.login);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('reports a retry delay that matches the window, not a fixed guess', () => {
    const key = 'test:retry';
    const start = 5_000_000;
    for (let i = 0; i < LIMITS.login.limit; i += 1) {
      rateLimit(key, { ...LIMITS.login, now: start });
    }
    const blocked = rateLimit(key, { ...LIMITS.login, now: start });
    expect(blocked.retryAfterSeconds).toBe(LIMITS.login.windowMs / 1000);
  });

  it('lets the window slide', () => {
    const key = 'test:slide';
    const start = 1_000_000;
    for (let i = 0; i < LIMITS.login.limit; i += 1) {
      rateLimit(key, { ...LIMITS.login, now: start });
    }
    expect(rateLimit(key, { ...LIMITS.login, now: start }).allowed).toBe(false);
    expect(rateLimit(key, { ...LIMITS.login, now: start + LIMITS.login.windowMs + 1 }).allowed).toBe(true);
  });

  it('keeps separate buckets per key', () => {
    for (let i = 0; i < LIMITS.login.limit; i += 1) rateLimit('ip-a', LIMITS.login);
    expect(rateLimit('ip-a', LIMITS.login).allowed).toBe(false);
    expect(rateLimit('ip-b', LIMITS.login).allowed).toBe(true);
  });

  it('peeks without spending, and consumes only when told to', () => {
    const key = 'test:peek';
    const config = { limit: 2, windowMs: 60_000 };

    expect(peekLimit(key, config).remaining).toBe(2);
    expect(peekLimit(key, config).remaining).toBe(2); // peeking is free

    consume(key, config);
    expect(peekLimit(key, config).remaining).toBe(1);

    consume(key, config);
    expect(peekLimit(key, config).allowed).toBe(false);
  });
});

describe('identifying the caller', () => {
  const originalHops = process.env.TRUSTED_PROXY_HOPS;

  afterEach(() => {
    if (originalHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = originalHops;
  });

  function requestFrom(headers: Record<string, string>): Request {
    return new Request('http://localhost/api/bookings', { headers });
  }

  it('ignores x-forwarded-for when no proxy is trusted', () => {
    delete process.env.TRUSTED_PROXY_HOPS;

    // The header is written by whoever sends the request. Trusting it blindly
    // let an audit reset its own budget by inventing a new address.
    const a = clientIdentity(requestFrom({ 'x-forwarded-for': '10.0.0.1' }), 'booking');
    const b = clientIdentity(requestFrom({ 'x-forwarded-for': '10.0.0.2' }), 'booking');

    expect(a.trusted).toBe(false);
    expect(a.key).toBe(b.key);
  });

  it('spoofing a new address cannot buy a fresh budget', () => {
    delete process.env.TRUSTED_PROXY_HOPS;
    const config = { limit: 3, windowMs: 60_000 };

    for (let i = 0; i < config.limit; i += 1) {
      const identity = clientIdentity(requestFrom({ 'x-forwarded-for': `10.0.0.${i}` }), 'booking');
      rateLimit(identity.key, config);
    }

    const rotated = clientIdentity(requestFrom({ 'x-forwarded-for': '203.0.113.99' }), 'booking');
    expect(rateLimit(rotated.key, config).allowed).toBe(false);
  });

  it('reads the hop a trusted proxy controls, not the client-supplied ones', () => {
    process.env.TRUSTED_PROXY_HOPS = '1';

    // "spoofed" is the client's own text; our proxy appended the real address.
    const identity = clientIdentity(
      requestFrom({ 'x-forwarded-for': '203.0.113.9, 198.51.100.4' }),
      'booking',
    );

    expect(identity.trusted).toBe(true);
    expect(identity.key).toBe('booking:198.51.100.4');
  });

  it('separates real addresses once a proxy is trusted', () => {
    process.env.TRUSTED_PROXY_HOPS = '1';
    const a = clientIdentity(requestFrom({ 'x-forwarded-for': '198.51.100.4' }), 'booking');
    const b = clientIdentity(requestFrom({ 'x-forwarded-for': '198.51.100.5' }), 'booking');
    expect(a.key).not.toBe(b.key);
  });

  it('falls back to a shared bucket that is wide enough for real traffic', () => {
    delete process.env.TRUSTED_PROXY_HOPS;
    const identity = clientIdentity(requestFrom({}), 'booking');

    expect(identity.trusted).toBe(false);
    // Without a proxy every visitor shares one bucket, so the per-address
    // ceiling would lock out the ninth genuine customer of the evening.
    expect(limitFor(identity, 'bookingCreate')).toBe(SHARED_LIMITS.bookingCreate);
    expect(SHARED_LIMITS.bookingCreate.limit).toBeGreaterThan(LIMITS.bookingCreate.limit * 10);
  });

  it('uses the tight per-address budgets once a proxy is trusted', () => {
    process.env.TRUSTED_PROXY_HOPS = '1';
    const identity = clientIdentity(requestFrom({ 'x-forwarded-for': '198.51.100.4' }), 'booking');
    expect(limitFor(identity, 'bookingCreate')).toBe(LIMITS.bookingCreate);
  });

  it('gives attempts far more room than creations', () => {
    // A lost slot race or a mistyped phone number must not cost a booking.
    expect(LIMITS.bookingAttempt.limit).toBeGreaterThan(LIMITS.bookingCreate.limit * 3);
  });
});

describe('calendar export', () => {
  const booking: Booking = {
    id: '11111111-2222-3333-4444-555555555555',
    customerName: 'Ali',
    customerPhone: '+46762327108',
    customerEmail: null,
    serviceId: 'klippning',
    serviceName: 'Klippning',
    priceSek: 100,
    currency: 'SEK',
    date: '2026-08-31',
    startTime: '18:00',
    endTime: '18:30',
    startUtc: '2026-08-31T16:00:00.000Z',
    endUtc: '2026-08-31T16:30:00.000Z',
    timezone: 'Europe/Stockholm',
    status: 'CONFIRMED',
    notes: null,
    createdAt: '2026-08-27T10:00:00.000Z',
    updatedAt: '2026-08-27T10:00:00.000Z',
  };

  it('writes a valid VEVENT with the correct UTC instants', () => {
    const ics = buildIcs(booking);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART:20260831T160000Z');
    expect(ics).toContain('DTEND:20260831T163000Z');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics.endsWith('\r\n')).toBe(true);
  });

  it('uses CRLF line endings as the spec requires', () => {
    const ics = buildIcs(booking);
    expect(ics.split('\r\n').length).toBeGreaterThan(10);
    expect(/[^\r]\n/.test(ics)).toBe(false);
  });

  it('states only verified location details', () => {
    const ics = buildIcs(booking);
    expect(ics).toContain('Hårstudio Salong');
    expect(ics).toContain('Lidköping');
    // No street address exists for this business; none may appear.
    expect(ics).not.toMatch(/\d+\s+(gatan|vägen|gata|väg)/i);
  });

  it('escapes commas and semicolons in text values', () => {
    const ics = buildIcs(booking);
    const locationLine = ics.split('\r\n').find((line) => line.startsWith('LOCATION:'))!;
    expect(locationLine).toContain('\\,');
  });

  it('folds long lines to 75 octets', () => {
    for (const line of buildIcs(booking).split('\r\n')) {
      expect(Buffer.from(line, 'utf8').length).toBeLessThanOrEqual(75);
    }
  });
});
