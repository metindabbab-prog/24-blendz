/**
 * PostgreSQL connection, schema and migrations.
 *
 * The booking guarantee is unchanged from the SQLite implementation this
 * replaced, and still rests on two independent things:
 *
 *   1. A partial UNIQUE index on (date, start_time) covering the statuses that
 *      hold a slot. The database itself refuses a second active booking on the
 *      same slot, whatever the application does.
 *   2. A transaction that takes a per-slot advisory lock before it reads
 *      availability, so the check and the insert cannot interleave. This is
 *      what `BEGIN IMMEDIATE` did under SQLite, narrowed to one slot so
 *      unrelated bookings still run in parallel.
 *
 * Postgres rather than SQLite because this deploys to Netlify Functions, where
 * the filesystem is read-only and per-invocation — a file-backed database
 * cannot persist a booking or share it with the next request.
 */

import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { DEFAULT_SCHEDULE } from '@/config/business';

/**
 * Statuses that occupy a slot. A CANCELLED booking releases its time; every
 * other status keeps holding it, which is what the partial unique index below
 * enforces.
 */
export const SLOT_HOLDING_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'] as const;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS bookings (
  id             TEXT PRIMARY KEY,
  customer_name  TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT,
  service_id     TEXT NOT NULL,
  service_name   TEXT NOT NULL,
  price_sek      INTEGER NOT NULL,
  currency       TEXT NOT NULL,
  date           TEXT NOT NULL,
  start_time     TEXT NOT NULL,
  end_time       TEXT NOT NULL,
  start_utc      TEXT NOT NULL,
  end_utc        TEXT NOT NULL,
  timezone       TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('PENDING','CONFIRMED','CANCELLED','COMPLETED','NO_SHOW')),
  notes          TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

-- The double-booking guarantee. Two active bookings can never share a start.
CREATE UNIQUE INDEX IF NOT EXISTS ux_bookings_active_slot
  ON bookings (date, start_time)
  WHERE status IN ('PENDING','CONFIRMED','COMPLETED','NO_SHOW');

CREATE INDEX IF NOT EXISTS ix_bookings_date ON bookings (date);
CREATE INDEX IF NOT EXISTS ix_bookings_start_utc ON bookings (start_utc);
CREATE INDEX IF NOT EXISTS ix_bookings_status ON bookings (status);

CREATE TABLE IF NOT EXISTS blocked_times (
  id         TEXT PRIMARY KEY,
  date       TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time   TEXT NOT NULL,
  reason     TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_blocked_date ON blocked_times (date);

CREATE TABLE IF NOT EXISTS schedule (
  weekday    INTEGER PRIMARY KEY CHECK (weekday BETWEEN 0 AND 6),
  is_open    BOOLEAN NOT NULL,
  opens_at   TEXT NOT NULL,
  closes_at  TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

/**
 * Thrown when the database is unreachable or unconfigured, with the reason
 * spelled out rather than surfacing as an opaque 500.
 */
export class DatabaseUnavailableError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'DatabaseUnavailableError';
    if (cause !== undefined) this.cause = cause;
  }
}

function connectionString(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new DatabaseUnavailableError(
      'DATABASE_URL is not set. This app stores bookings in PostgreSQL. On Netlify set it under ' +
        'Site configuration → Environment variables, using the pooled connection string if the ' +
        'provider offers one.',
    );
  }
  return url;
}

/**
 * The pool is cached on the module, which a serverless runtime reuses for the
 * life of a warm container. `max: 1` keeps a burst of concurrent invocations
 * from exhausting the database's connection limit — the pooled endpoint that
 * Neon and Supabase provide does the real multiplexing upstream.
 */
let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) return pool;

  const url = connectionString();
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || /sslmode=disable/.test(url);

  pool = new Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL_MAX ?? 1),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    /*
     * Managed Postgres requires TLS; a local development database does not
     * offer it. The certificate is verified: bookings carry a customer's name
     * and phone number across the public internet, and an unverified
     * connection is one a man in the middle can terminate. Providers issuing
     * self-signed certificates (some RDS setups) need their CA bundle in
     * DATABASE_SSL_CA, or DATABASE_SSL_NO_VERIFY=true as a deliberate,
     * documented downgrade.
     */
    ssl: isLocal
      ? false
      : {
          rejectUnauthorized: process.env.DATABASE_SSL_NO_VERIFY !== 'true',
          ...(process.env.DATABASE_SSL_CA ? { ca: process.env.DATABASE_SSL_CA } : {}),
        },
  });

  // A pool with no error listener takes the process down on an idle-client drop.
  pool.on('error', (error) => {
    console.error('[db] idle client error', error);
  });

  return pool;
}

/** Test helper: point the module at an isolated database. */
export function __setPoolForTests(next: Pool | null): void {
  pool = next;
  ready = null;
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  const closing = pool;
  pool = null;
  ready = null;
  await closing.end();
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export type Sql = Pool | PoolClient;

export async function query<T extends QueryResultRow>(
  sql: string,
  params: readonly unknown[] = [],
  client?: Sql,
): Promise<T[]> {
  const target = client ?? getPool();
  const result = await target.query<T>(sql, params as unknown[]);
  return result.rows;
}

/** Runs `work` inside a transaction, rolling back on any thrown value. */
export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // The connection is already broken; the original error is the useful one.
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Serializes everything touching one slot on one day, until the transaction
 * ends. Two requests for the same time queue behind each other; two requests
 * for different times do not.
 */
export async function lockSlot(client: PoolClient, date: string, startTime: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${date}T${startTime}`]);
}

/** Postgres unique-violation SQLSTATE. */
export const UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === UNIQUE_VIOLATION
  );
}

/* ------------------------------------------------------------------ */
/* Migrations                                                          */
/* ------------------------------------------------------------------ */

let ready: Promise<void> | null = null;

/**
 * Creates the schema and seeds the weekly hours, once per process.
 *
 * Every entry point awaits this, so a cold serverless invocation against a
 * fresh database still finds its tables. An advisory lock plus
 * `CREATE ... IF NOT EXISTS` makes it safe for several containers to race here.
 */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = migrate().catch((error: unknown) => {
      // A failed migration must not be cached as if it had succeeded.
      ready = null;
      throw error;
    });
  }
  return ready;
}

async function migrate(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', ['24blendz:migrate']);
    try {
      await client.query(SCHEMA);
      await seedSchedule(client);
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', ['24blendz:migrate']);
    }
  } finally {
    client.release();
  }
}

async function seedSchedule(client: PoolClient): Promise<void> {
  const now = new Date().toISOString();

  // DO NOTHING on conflict: seeding must never overwrite hours the barber has
  // since edited, however many containers run this concurrently.
  for (const day of DEFAULT_SCHEDULE) {
    await client.query(
      `INSERT INTO schedule (weekday, is_open, opens_at, closes_at, updated_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (weekday) DO NOTHING`,
      [day.weekday, day.isOpen, day.opensAt, day.closesAt, now],
    );
  }
}
