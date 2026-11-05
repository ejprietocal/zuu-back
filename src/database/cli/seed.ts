/**
 * `npm run seed`: inserta (o restaura) los datos de demostración. Idempotente; requiere haber corrido las migraciones.
 * Con `--si-vacia` no hace nada si ya hay usuarios (para el arranque del contenedor: no pisa los datos que alguien ya cambió).
 */
import { cargarEntornoDeArchivo } from '../../config/entorno.js';
import { crearPool } from '../pool.js';
import { contarFilas } from '../seeds/contar-filas.js';
import { sembrar } from '../seeds/seed-runner.js';

async function main(): Promise<void> {
  const entorno = cargarEntornoDeArchivo();
  const pool = crearPool(entorno);
  try {
    if (process.argv.includes('--si-vacia')) {
      const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM usuarios');
      if (rows[0].n > 0) {
        console.log(`La base ya tiene ${rows[0].n} usuarios: no se siembra (usa «npm run seed» para restaurar los datos de demostración).`);
        return;
      }
    }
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
