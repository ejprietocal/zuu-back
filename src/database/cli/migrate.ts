/**
 *   npm run migration:run      aplica las migraciones pendientes (en orden)
 *   npm run migration:revert   revierte la última migración aplicada
 *   npm run migration:status   lista aplicadas y pendientes
 */
import { cargarEntornoDeArchivo } from '../../config/entorno.js';
import { ejecutarMigraciones, type OrdenMigracion } from '../migrador.js';
import { crearPool } from '../pool.js';

const ORDENES: readonly OrdenMigracion[] = ['up', 'down', 'status'];

async function main(): Promise<void> {
  const orden = (process.argv[2] ?? 'up') as OrdenMigracion;
  if (!ORDENES.includes(orden)) throw new Error(`Comando desconocido «${orden}». Usa up, down o status.`);
  const pool = crearPool(cargarEntornoDeArchivo());
  try {
    await ejecutarMigraciones(pool, orden);
  } finally {
    await pool.end();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
