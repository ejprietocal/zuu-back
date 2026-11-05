/** Lectura del juego de datos BASE (`src/database/seeds/data/*.json`), que este módulo nunca modifica. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConjuntoDatos, NombreArchivo } from './tipos.js';

export const DIRECTORIO_BASE = join(import.meta.dirname, '..', 'seeds', 'data');

/** Los 16 archivos del juego base (los de Etapa 2 no existen allí). */
export type DatosBase = Omit<ConjuntoDatos, 'transportadores' | 'profesionales' | 'servicios'>;

const ARCHIVOS_BASE: readonly (keyof DatosBase)[] = [
  'departamentos',
  'municipios',
  'categorias',
  'usuarios',
  'aliados',
  'productos',
  'comision-config',
  'pedidos',
  'pedido-eventos',
  'pagos',
  'liquidaciones',
  'comisiones',
  'calificaciones',
  'cotizaciones',
  'favoritos',
  'listas-recurrentes',
];

export function leerBase(directorio: string = DIRECTORIO_BASE): DatosBase {
  const salida: Record<string, unknown[]> = {};
  for (const nombre of ARCHIVOS_BASE) {
    salida[nombre] = JSON.parse(readFileSync(join(directorio, `${nombre}.json`), 'utf8')) as unknown[];
  }
  return salida as unknown as DatosBase;
}

/** Copia profunda: el generador parte de una copia para no alterar nunca los datos leídos. */
export function clonar<T>(valor: T): T {
  return structuredClone(valor);
}

export type { NombreArchivo };
