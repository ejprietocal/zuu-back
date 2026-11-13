/**
 * Genera `migrations/0104_membresias_datos_demo.{up,down}.sql` desde `seeds/data/membresias.json` (ver
 * `seeds/membresias-sql.ts`). Determinístico: dos corridas dan los mismos archivos.
 *
 *   npm run db:sql-membresias
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { construirSqlMembresias, type DatosMembresias } from '../seeds/membresias-sql.js';

const RAIZ = join(import.meta.dirname, '..');
const DATOS = join(RAIZ, 'seeds', 'data', 'membresias.json');
const MIGRACIONES = join(RAIZ, 'migrations');

const datos = JSON.parse(await readFile(DATOS, 'utf8')) as DatosMembresias;
const { up, down } = construirSqlMembresias(datos);

await writeFile(join(MIGRACIONES, '0104_membresias_datos_demo.up.sql'), up);
await writeFile(join(MIGRACIONES, '0104_membresias_datos_demo.down.sql'), down);
// oxlint-disable-next-line no-console
console.log(
  `0104 generada: ${datos.planes.length} planes, ${datos.membresias.length} membresías, ${datos.membresias.reduce((s, m) => s + m.pagos.length, 0)} pagos.`,
);
