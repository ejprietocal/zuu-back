import { createHash } from 'node:crypto';

/** Espacio de nombres DNS de RFC 4122 (el mismo que usa `zuu-front/tools/generar-mocks.mjs`). */
const NS = Buffer.from('6ba7b8109dad11d180b400c04fd430c8', 'hex');

/**
 * UUID v5 determinístico sobre el nombre, idéntico al `uuid()` del generador del front:
 * `uuid('dep:antioquia')` da siempre el mismo identificador.
 */
export function uuid(nombre: string): string {
  const h = createHash('sha1').update(NS).update(`zuagroo:${nombre}`).digest();
  h[6] = ((h[6] ?? 0) & 0x0f) | 0x50;
  h[8] = ((h[8] ?? 0) & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** «Aves de Postura» → `aves-de-postura` (sin tildes, solo a-z0-9 y guiones). */
export function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Sin tildes ni signos, para correos y teléfonos. */
export const sinTildes = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
