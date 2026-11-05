/**
 * `npm run db:reset`: borra TODO el esquema `public`, vuelve a migrar y a sembrar. Solo para desarrollo.
 * Es la única forma de limpiar `pedido_eventos` (solo-inserción) sin tocar los triggers.
 */
import { cargarEntornoDeArchivo } from '../../config/entorno.js';
import { ejecutarMigraciones } from '../migrador.js';
import { crearPool } from '../pool.js';
import { contarFilas } from '../seeds/contar-filas.js';
import { sembrar } from '../seeds/seed-runner.js';

async function main(): Promise<void> {
  const entorno = cargarEntornoDeArchivo();
  if (entorno.NODE_ENV === 'production') throw new Error('db:reset está deshabilitado con NODE_ENV=production.');
  const pool = crearPool(entorno);
  try {
    console.log(`Reiniciando la base «${entorno.DB_NAME}» en ${entorno.DB_HOST}:${entorno.DB_PORT}…`);
    await pool.query('DROP SCHEMA public CASCADE');
    await pool.query('CREATE SCHEMA public');
    await ejecutarMigraciones(pool, 'up');
    await sembrar(pool, entorno.BCRYPT_ROUNDS);
    console.log('Base reiniciada y sembrada. Filas por tabla:');
    console.table(await contarFilas(pool));
  } finally {
    await pool.end();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
