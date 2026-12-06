/**
 * Foto de portada de las categorías (migración 0010). Funciones puras compartidas por el catálogo público y la administración.
 *
 * Prioridad: la foto SUBIDA por el administrador (`categoria_imagenes`) y, si no hay, el ENLACE guardado en `categorias.imagen`
 * (las fotos de demostración de la 0110). La foto subida se publica en `GET /api/v1/categorias/{slug}/imagen?v={version}`:
 * `version` cambia en cada subida (secuencia de la base, nunca se repite), así que la URL puede cachearse un año.
 */
import { RAIZ_API } from '../../../app.setup.js';

export type OrigenImagenCategoria = 'subida' | 'enlace';

/** Lo mínimo que hace falta para decidir la foto de una categoría (sin los bytes). */
export interface FuenteImagenCategoria {
  slug: string;
  /** `categorias.imagen`: enlace http/https o `null`. */
  imagenEnlace: string | null;
  /** `categoria_imagenes.version` si hay foto subida; `null` si no. */
  imagenVersion: number | null;
}

/** Ruta de la foto subida desde la raíz del dominio de la API (con el prefijo global y la versión reales). */
export const rutaImagenCategoria = (slug: string, version: number): string =>
  `${RAIZ_API}/categorias/${encodeURIComponent(slug)}/imagen?v=${version}`;

export function origenImagenCategoria(c: FuenteImagenCategoria): OrigenImagenCategoria | null {
  if (c.imagenVersion !== null) return 'subida';
  return c.imagenEnlace ? 'enlace' : null;
}

/** Lo que ve el público (y el admin) en `imagen`: la ruta de la foto subida, el enlace tal cual o `null`. */
export function imagenCategoria(c: FuenteImagenCategoria): string | null {
  if (c.imagenVersion !== null) return rutaImagenCategoria(c.slug, c.imagenVersion);
  return c.imagenEnlace || null;
}

/** ETag fuerte de una versión de la foto: `"v3"`. */
export const etagImagenCategoria = (version: number): string => `"v${version}"`;

/** Versiones que el cliente dice tener en `If-None-Match` (`"v3"`, `W/"v3"`, listas separadas por comas o `*`). */
export interface VersionesConocidas {
  /** `If-None-Match: *` (cualquier versión sirve). */
  todas: boolean;
  versiones: number[];
}

const ETAG_VERSION = /^(?:W\/)?"v(\d{1,9})"$/;

export function versionesConocidas(ifNoneMatch: string | undefined): VersionesConocidas {
  const partes = (ifNoneMatch ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const versiones = partes.flatMap((p) => {
    const m = ETAG_VERSION.exec(p);
    return m ? [Number(m[1])] : [];
  });
  return { todas: partes.includes('*'), versiones };
}

/** `true` si el cliente ya tiene esta versión en caché: se responde `304` sin enviar los bytes. */
export const clienteTieneVersion = (conocidas: VersionesConocidas, version: number): boolean =>
  conocidas.todas || conocidas.versiones.includes(version);
