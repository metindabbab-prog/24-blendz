import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/tests/**/*.test.ts'],
    // One real PostgreSQL is started for the run; see vitest.globalSetup.ts.
    globalSetup: ['./vitest.globalSetup.ts'],
    // The booking suite shares one database, so files must not race each other.
    fileParallelism: false,
    globals: false,
    // Starting Postgres on a cold machine can take a moment.
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
