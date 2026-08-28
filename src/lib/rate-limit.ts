/**
 * Sliding-window rate limiting, in process memory.
 *
 * Deliberately dependency-free: one salon on one Node process does not need
 * Redis, and adding it would cost money and a moving part for no gain. If the
 * app is ever scaled to multiple instances this is the one module to swap —
 * see the note in the README.
 */

type Hit = { timestamps: number[] };

const buckets = new Map<string, Hit>();

/** Drop empty buckets occasionally so a long-running process cannot grow forever. */
let lastSweep = 0;
const SWEEP_INTERVAL_MS = 60_000;

function sweep(now: number, windowMs: number): void {
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  for (const [key, hit] of buckets) {
    if (hit.timestamps.length === 0 || now - hit.timestamps[hit.timestamps.length - 1]! > windowMs) {
      buckets.delete(key);
    }
  }
}

export type LimitConfig = { limit: number; windowMs: number; now?: number };
export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number };

function recent(key: string, now: number, windowMs: number): number[] {
  const hit = buckets.get(key);
  if (!hit) return [];
  return hit.timestamps.filter((t) => t > now - windowMs);
}

/** Would this request be allowed? Does not spend anything. */
export function peekLimit(key: string, options: LimitConfig): RateLimitResult {
  const now = options.now ?? Date.now();
  const hits = recent(key, now, options.windowMs);

  if (hits.length >= options.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((hits[0]! + options.windowMs - now) / 1000)),
    };
  }

  return { allowed: true, remaining: options.limit - hits.length, retryAfterSeconds: 0 };
}

/** Spends one unit of the budget, whether or not it was over. */
export function consume(key: string, options: LimitConfig): void {
  const now = options.now ?? Date.now();
  sweep(now, options.windowMs);
  const hits = recent(key, now, options.windowMs);
  hits.push(now);
  buckets.set(key, { timestamps: hits });
}

/** Peek and spend in one step — the right call for "count every attempt". */
export function rateLimit(key: string, options: LimitConfig): RateLimitResult {
  const verdict = peekLimit(key, options);
  consume(key, options);
  return verdict;
}

/** Test helper. */
export function __resetRateLimits(): void {
  buckets.clear();
  lastSweep = 0;
  warnedAboutProxy = false;
}

/* ------------------------------------------------------------------ */
/* Who is calling                                                      */
/* ------------------------------------------------------------------ */

export type ClientIdentity = {
  key: string;
  /** True when the address was derived from a proxy we actually trust. */
  trusted: boolean;
};

/**
 * How many proxies sit in front of this app and append to `x-forwarded-for`.
 * Zero — the default — means the header is attacker-controlled and is ignored.
 */
function trustedProxyHops(): number {
  const raw = process.env.TRUSTED_PROXY_HOPS?.trim();
  const parsed = raw ? Number(raw) : 0;
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

let warnedAboutProxy = false;

/**
 * Identifies the caller for rate-limiting purposes.
 *
 * `x-forwarded-for` is written by whoever sends the request, so trusting it
 * blindly means anyone can reset their own budget by inventing a new address —
 * which is exactly how an audit walked straight through the booking limit.
 * The header is only read when `TRUSTED_PROXY_HOPS` says a proxy of ours put it
 * there, and then only the hop that proxy controls; entries to the left of it
 * are the client's own text and are ignored.
 *
 * With no trusted proxy there is no way to tell callers apart, so everyone
 * shares one bucket. That bucket therefore has to be wide enough never to block
 * real customers — see SHARED_LIMITS.
 */
export function clientIdentity(request: Request, prefix: string): ClientIdentity {
  const hops = trustedProxyHops();

  if (hops > 0) {
    const chain = (request.headers.get('x-forwarded-for') ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);

    // Proxies append, so the client sits `hops` entries from the right.
    const forwarded = chain[chain.length - hops];
    if (forwarded) return { key: `${prefix}:${forwarded}`, trusted: true };

    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp) return { key: `${prefix}:${realIp}`, trusted: true };
  }

  if (!warnedAboutProxy && process.env.NODE_ENV === 'production' && hops === 0) {
    warnedAboutProxy = true;
    console.warn(
      '[rate-limit] TRUSTED_PROXY_HOPS is not set, so callers cannot be told apart and all ' +
        'share one generous bucket. Set it to the number of proxies in front of this app to ' +
        'get per-address limits.',
    );
  }

  return { key: `${prefix}:shared`, trusted: false };
}

/* ------------------------------------------------------------------ */
/* Budgets                                                             */
/* ------------------------------------------------------------------ */

export type LimitName = 'bookingAttempt' | 'bookingCreate' | 'availability' | 'login';

/**
 * Per-address budgets.
 *
 * Booking is split in two on purpose. A customer who loses a slot race, mistypes
 * their phone number and tries a closed Saturday has made three *attempts* and
 * zero bookings — charging those against the same small budget locked real
 * people out for ten minutes. Attempts get a wide budget that still stops a
 * script; only a booking that is actually created spends the tight one.
 */
export const LIMITS: Record<LimitName, { limit: number; windowMs: number }> = {
  bookingAttempt: { limit: 40, windowMs: 10 * 60_000 },
  bookingCreate: { limit: 8, windowMs: 10 * 60_000 },
  availability: { limit: 120, windowMs: 60_000 },
  login: { limit: 6, windowMs: 15 * 60_000 },
};

/**
 * Budgets for when every caller shares one bucket because no proxy is
 * configured. Wide enough that a busy evening never trips them, tight enough
 * that a runaway script still stops.
 */
export const SHARED_LIMITS: Record<LimitName, { limit: number; windowMs: number }> = {
  bookingAttempt: { limit: 900, windowMs: 10 * 60_000 },
  bookingCreate: { limit: 300, windowMs: 10 * 60_000 },
  availability: { limit: 6000, windowMs: 60_000 },
  login: { limit: 120, windowMs: 15 * 60_000 },
};

export function limitFor(identity: ClientIdentity, name: LimitName): { limit: number; windowMs: number } {
  return identity.trusted ? LIMITS[name] : SHARED_LIMITS[name];
}
