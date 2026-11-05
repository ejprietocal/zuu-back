/**
 * `npm run db:sql-demo`: genera la migración de datos de demostración (juego grande) en `src/database/migrations/`.
 *
 *   npm run db:sql-demo                  genera src/database/migrations/0100_datos_demo.up.sql y .down.sql
 *   (regenerarla cambia su huella: si ya se aplicó en algún entorno, agrega una migración nueva en vez de regenerar)
 *   npm run db:sql-demo -- --verificar   además la aplica en una base nueva (2 veces), comprueba la integridad y la revierte
 *   npm run db:sql-demo -- --conservar-json   deja la carpeta temporal con los JSON generados
 *
 * Usa solo las bases desechables `zuagroo_datos_tmp` y `zuagroo_datos_check` (las crea y las borra).
 */
import { join } from 'node:path';
import { cargarEntornoDeArchivo } from '../../config/entorno.js';
import { generarSqlDemo } from '../datos-demo/pipeline.js';
import { verificarSqlDemo } from '../datos-demo/verificar.js';

const RAIZ = join(import.meta.dirname, '..', '..', '..');

async function main(): Promise<void> {
  const entorno = cargarEntornoDeArchivo();
  if (entorno.NODE_ENV === 'production') throw new Error('db:sql-demo está deshabilitado con NODE_ENV=production.');
  const log = (m: string): void => console.log(m);
  const t0 = Date.now();
  const r = await generarSqlDemo({
    entorno,
    salida: join(RAIZ, 'src', 'database', 'migrations'),
    conservarJson: process.argv.includes('--conservar-json'),
    log,
  });
  console.log('\nFilas por tabla en la migración:');
  console.table(Object.fromEntries(r.conteos.map((c) => [c.tabla, c.filas])));
  console.log(`Volcado con: ${r.origenVolcado}`);
  console.log(`${r.archivoUp}\n  ${(r.bytesUp / 1024 / 1024).toFixed(2)} MB · sha256 ${r.sha256Up}`);
  console.log(r.archivoDown);
  if (r.carpetaJson) console.log(`JSON generados en ${r.carpetaJson}`);
  console.log(`Listo en ${((Date.now() - t0) / 1000).toFixed(1)} s.`);

  if (process.argv.includes('--verificar')) {
    console.log('\nVerificando en una base nueva…');
    const fallos = await verificarSqlDemo({ entorno, archivoUp: r.archivoUp, archivoDown: r.archivoDown, log });
    if (fallos > 0) throw new Error(`La verificación encontró ${fallos} problema(s).`);
    console.log('Verificación completa: todo correcto.');
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
