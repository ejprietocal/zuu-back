import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // Las pruebas e2e golpean la base de datos local ya migrada y sembrada (docker compose up -d, migration:run, seed).
    env: {
      NODE_ENV: 'test',
      THROTTLE_LOGIN_LIMIT: '1000',
      THROTTLE_GENERAL_LIMIT: '10000',
    },
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
