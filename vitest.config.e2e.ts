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
      // E4 (POST /profesionales/:id/contactos) tiene límite propio; la prueba del 429 lo baja solo dentro de su archivo.
      THROTTLE_CONTACTOS_LIMIT: '10000',
      // Experiencias: X3 (solicitudes) y X4 (eventos) tienen límite propio; la prueba del 429 lo baja solo dentro de su archivo.
      THROTTLE_SOLICITUDES_LIMIT: '10000',
      THROTTLE_EVENTOS_LIMIT: '10000',
    },
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
