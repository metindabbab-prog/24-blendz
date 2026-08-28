import { Pool } from 'pg';
import { inject } from 'vitest';
import { __setPoolForTests, closePool, ensureSchema } from '@/lib/db';

/**
 * Test access to a real PostgreSQL database.
 *
 * Deliberately a real server rather than an in-memory emulator: the booking
 * guarantee depends on a partial UNIQUE index and `pg_advisory_xact_lock`, and
 * an emulator that quietly ignores either would report a passing test for a
 * broken guarantee. `vitest.globalSetup.ts` starts one Postgres for the run.
 */

export function testDatabaseUrl(): string {
  return process.env.TEST_DATABASE_URL?.trim() || inject('databaseUrl');
}

/**
 * Points the application's own pool at the test database and creates the
 * schema. Returns a pool for direct assertions, e.g. writing a row that
 * bypasses the application to prove the index still refuses it.
 */
export async function connectTestDatabase(): Promise<Pool> {
  const url = testDatabaseUrl();
  process.env.DATABASE_URL = url;

  const pool = new Pool({ connectionString: url, max: 4, ssl: false });
  __setPoolForTests(pool);
  await ensureSchema();
  return pool;
}

export async function disconnectTestDatabase(): Promise<void> {
  await closePool();
}

/**
 * Empties the booking data between tests, leaving the schedule seeded — the
 * same starting point the application has on a fresh database.
 */
export async function resetTestData(pool: Pool): Promise<void> {
  await pool.query('TRUNCATE bookings, blocked_times');
  await pool.query('DELETE FROM schedule');
  const { DEFAULT_SCHEDULE } = await import('@/config/business');
  const now = new Date().toISOString();
  for (const day of DEFAULT_SCHEDULE) {
    await pool.query(
      `INSERT INTO schedule (weekday, is_open, opens_at, closes_at, updated_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [day.weekday, day.isOpen, day.opensAt, day.closesAt, now],
    );
  }
}
