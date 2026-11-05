/** `npm run seed`: inserta (o restaura) los datos de demostración. Idempotente; requiere haber corrido las migraciones. */
import { cargarEntornoDeArchivo } from '../../config/entorno.js';
import { crearPool } from '../pool.js';
import { contarFilas } from '../seeds/contar-filas.js';
import { sembrar } from '../seeds/seed-runner.js';

async function main(): Promise<void> {
  const entorno = cargarEntornoDeArchivo();
  const pool = crearPool(entorno);
  try {
    await sembrar(pool, entorno.BCRYPT_ROUNDS);
    console.log('Datos de demostración sembrados. Filas por tabla:');
    console.table(await contarFilas(pool));
  } finally {
    await pool.end();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
