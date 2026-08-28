#!/usr/bin/env node
/**
 * A local PostgreSQL for development, so `npm run dev` and `npm run e2e` have a
 * real database without anyone installing a server.
 *
 * Production uses a managed Postgres — see DATABASE_URL in .env.example. This
 * script exists only so local work matches production instead of running on a
 * different engine.
 *
 *   node scripts/dev-db.mjs          keep it running in the foreground
 *
 * The data directory is kept between runs, so local bookings survive a restart.
 */

import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const PORT = Number(process.env.DEV_PG_PORT ?? 54330);
const DIR = resolve('data/postgres');
const URL = `postgresql://postgres:postgres@127.0.0.1:${PORT}/blendz`;

const postgres = new EmbeddedPostgres({
  databaseDir: DIR,
  user: 'postgres',
  password: 'postgres',
  port: PORT,
  persistent: true,
});

const firstRun = !existsSync(DIR);
if (firstRun) await postgres.initialise();
await postgres.start();
if (firstRun) await postgres.createDatabase('blendz');

console.log(`PostgreSQL listening on ${PORT}`);
console.log(`DATABASE_URL=${URL}`);
console.log('Ctrl-C to stop.');

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await postgres.stop();
    process.exit(0);
  });
}
