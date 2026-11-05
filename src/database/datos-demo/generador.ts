/**
 * Generador determinístico del juego de datos de demostración grande de Zu-Agroo.
 *
 * Expande el juego BASE (`seeds/data`, que no se toca) a un conjunto grande y coherente con la misma forma de
 * JSON: geografía ampliada, más de 30 proveedores, unos 1800 productos comparables, ~790 pedidos en todos los
 * estados con sus eventos, pagos, comisiones y liquidaciones, calificaciones, favoritos y listas recurrentes.
 * Con la misma semilla produce siempre exactamente los mismos datos.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Azar } from './azar.js';
import { DIRECTORIO_BASE, leerBase, type DatosBase } from './base.js';
import { generarEntidades } from './generar-entidades.js';
import { generarPedidos } from './generar-pedidos.js';
import { generarProductos } from './generar-productos.js';
import { generarResenas } from './generar-resenas.js';
import type { Mundo } from './mundo.js';
import { ARCHIVOS, type ConjuntoDatos } from './tipos.js';

/** Semilla fija del juego de datos (la fecha del «hoy» del proyecto). */
export const SEMILLA = 20261104;

export function generarMundo(base: DatosBase = leerBase(DIRECTORIO_BASE), semilla: number = SEMILLA): Mundo {
  const mundo = generarEntidades(base, new Azar(semilla));
  generarProductos(mundo);
  generarPedidos(mundo);
  generarResenas(mundo);
  return mundo;
}

export function generarConjunto(base?: DatosBase, semilla?: number): ConjuntoDatos {
  return generarMundo(base, semilla).datos;
}

/** Escribe un JSON por tabla (misma forma que `seeds/data`) en `directorio`. */
export function escribirConjunto(datos: ConjuntoDatos, directorio: string): void {
  mkdirSync(directorio, { recursive: true });
  for (const nombre of ARCHIVOS) {
    writeFileSync(join(directorio, `${nombre}.json`), `${JSON.stringify(datos[nombre], null, 2)}\n`);
  }
}
