import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';

/**
 * Starts one real PostgreSQL for the whole test run.
 *
 * The booking guarantee rests on a partial UNIQUE index and
 * `pg_advisory_xact_lock`. An in-memory emulator that silently ignores either
 * would let a broken guarantee report green, so the tests talk to a real
 * server. Set TEST_DATABASE_URL to point them at your own instead.
 */

const PORT = Number(process.env.TEST_PG_PORT ?? 54331);

export default async function setup({ provide }: TestProject) {
  const external = process.env.TEST_DATABASE_URL?.trim();
  if (external) {
    provide('databaseUrl', external);
    return;
  }

  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dataDir = mkdtempSync(join(tmpdir(), '24blendz-pg-'));

  const postgres = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: PORT,
    persistent: false,
  });

  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase('blendz_test');

  provide('databaseUrl', `postgresql://postgres:postgres@127.0.0.1:${PORT}/blendz_test`);

  return async () => {
    await postgres.stop();
    rmSync(dataDir, { recursive: true, force: true });
  };
}

declare module 'vitest' {
  interface ProvidedContext {
    databaseUrl: string;
  }
}
