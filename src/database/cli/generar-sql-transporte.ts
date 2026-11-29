/**
 * Genera `migrations/0109_transporte_datos_demo.{up,down}.sql` desde `seeds/data/transporte.json` (ver `seeds/transporte-sql.ts`).
 * Determinístico: dos corridas dan los mismos archivos.
 *
 *   npm run db:sql-transporte
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { construirSqlTransporte, type DatosTransporte } from '../seeds/transporte-sql.js';

const RAIZ = join(import.meta.dirname, '..');
const DATOS = join(RAIZ, 'seeds', 'data', 'transporte.json');
const MIGRACIONES = join(RAIZ, 'migrations');

const datos = JSON.parse(await readFile(DATOS, 'utf8')) as DatosTransporte;
const { up, down } = construirSqlTransporte(datos);

await writeFile(join(MIGRACIONES, '0109_transporte_datos_demo.up.sql'), up);
await writeFile(join(MIGRACIONES, '0109_transporte_datos_demo.down.sql'), down);
// oxlint-disable-next-line no-console
console.log(
  `0109 generada: ${datos.transportadores.length} transportadores, ${datos.transportadores.reduce((s, t) => s + t.zonas.length, 0)} zonas y ${datos.solicitudes.length} solicitudes de flete.`,
);
