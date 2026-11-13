/**
 * Genera `migrations/0102_experiencias_datos_demo.{up,down}.sql` desde `seeds/data/experiencias.json` (ver
 * `seeds/experiencias-sql.ts`). Determinístico: dos corridas dan los mismos archivos.
 *
 *   npm run db:sql-experiencias
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { construirSqlExperiencias, hashDeLaDemo, type DatosExperiencias } from '../seeds/experiencias-sql.js';

const RAIZ = join(import.meta.dirname, '..');
const DATOS = join(RAIZ, 'seeds', 'data', 'experiencias.json');
const MIGRACIONES = join(RAIZ, 'migrations');

const datos = JSON.parse(await readFile(DATOS, 'utf8')) as DatosExperiencias;
const hash = hashDeLaDemo(await readFile(join(MIGRACIONES, '0100_datos_demo.up.sql'), 'utf8'));
const { up, down } = construirSqlExperiencias(datos, hash);

await writeFile(join(MIGRACIONES, '0102_experiencias_datos_demo.up.sql'), up);
await writeFile(join(MIGRACIONES, '0102_experiencias_datos_demo.down.sql'), down);
// oxlint-disable-next-line no-console
console.log(
  `0102 generada: ${datos.establecimientos.length} establecimientos, ${datos.experiencias.length} experiencias, ${datos.solicitudes.length} solicitudes.`,
);
