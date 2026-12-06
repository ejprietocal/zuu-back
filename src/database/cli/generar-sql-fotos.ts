/**
 * Genera `migrations/0106_fotos_datos_demo.{up,down}.sql` y `migrations/0110_categorias_fotos_datos_demo.{up,down}.sql` desde
 * `seeds/data/fotos-demo.json` (ver `seeds/fotos-sql.ts`). Determinístico: dos corridas dan los mismos archivos.
 *
 *   npm run db:sql-fotos
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { construirSqlFotos, construirSqlFotosCategorias, type DatosFotos } from '../seeds/fotos-sql.js';

const RAIZ = join(import.meta.dirname, '..');
const DATOS = join(RAIZ, 'seeds', 'data', 'fotos-demo.json');
const MIGRACIONES = join(RAIZ, 'migrations');

const datos = JSON.parse(await readFile(DATOS, 'utf8')) as DatosFotos;
const { up, down } = construirSqlFotos(datos);
const categorias = construirSqlFotosCategorias(datos);

await writeFile(join(MIGRACIONES, '0106_fotos_datos_demo.up.sql'), up);
await writeFile(join(MIGRACIONES, '0106_fotos_datos_demo.down.sql'), down);
await writeFile(join(MIGRACIONES, '0110_categorias_fotos_datos_demo.up.sql'), categorias.up);
await writeFile(join(MIGRACIONES, '0110_categorias_fotos_datos_demo.down.sql'), categorias.down);
// oxlint-disable-next-line no-console
console.log(
  `0106 generada: ${Object.keys(datos.productos).length} productos, ${Object.keys(datos.establecimientos).length} establecimientos, ${Object.keys(datos.experiencias).length} experiencias y ${Object.keys(datos.profesionales).length} profesionales con foto.`,
);
// oxlint-disable-next-line no-console
console.log(`0110 generada: ${Object.keys(datos.categorias).length} categorías con foto de portada.`);
