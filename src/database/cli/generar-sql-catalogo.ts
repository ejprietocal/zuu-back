/**
 * Genera `migrations/0108_catalogo_datos_demo.{up,down}.sql` desde `seeds/data/catalogo-demo.json` (ver
 * `seeds/catalogo-sql.ts`). Determinístico: dos corridas dan los mismos archivos.
 *
 *   npm run db:sql-catalogo
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { construirSqlCatalogo, reglasDe, type DatosCatalogo } from '../seeds/catalogo-sql.js';

const RAIZ = join(import.meta.dirname, '..');
const DATOS = join(RAIZ, 'seeds', 'data', 'catalogo-demo.json');
const MIGRACIONES = join(RAIZ, 'migrations');

const datos = JSON.parse(await readFile(DATOS, 'utf8')) as DatosCatalogo;
const { up, down } = construirSqlCatalogo(datos);

await writeFile(join(MIGRACIONES, '0108_catalogo_datos_demo.up.sql'), up);
await writeFile(join(MIGRACIONES, '0108_catalogo_datos_demo.down.sql'), down);
// oxlint-disable-next-line no-console
console.log(
  `0108 generada: ${datos.tiendas.reduce((n, t) => n + t.secciones.length, 0)} secciones en ${datos.tiendas.length} tiendas y ${reglasDe(datos).length} prefijos.`,
);
