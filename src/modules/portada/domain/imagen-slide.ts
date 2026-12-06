/**
 * Foto de fondo de una diapositiva de la portada (migración 0011). Funciones puras compartidas por la portada pública y la
 * administración; mismas reglas que la foto de las categorías (`catalogo/domain/imagen-categoria.ts`).
 *
 * Prioridad: la foto SUBIDA por el administrador (`portada_slide_imagenes`) y, si no hay, el ENLACE guardado en
 * `portada_slides.imagen` (las fotos de demostración de la 0111). La foto subida se publica en
 * `GET /api/v1/portada/slides/{id}/imagen?v={version}`: `version` cambia en cada subida (secuencia de la base, nunca se
 * repite), así que la URL puede cachearse un año.
 */
import { RAIZ_API } from '../../../app.setup.js';

export type OrigenImagenSlide = 'subida' | 'enlace';

/** Lo mínimo que hace falta para decidir la foto de una diapositiva (sin los bytes). */
export interface FuenteImagenSlide {
  id: string;
  /** `portada_slides.imagen`: enlace http/https o `null`. */
  imagenEnlace: string | null;
  /** `portada_slide_imagenes.version` si hay foto subida; `null` si no. */
  imagenVersion: number | null;
}

/** Ruta de la foto subida desde la raíz del dominio de la API (con el prefijo global y la versión reales). */
export const rutaImagenSlide = (id: string, version: number): string =>
  `${RAIZ_API}/portada/slides/${encodeURIComponent(id)}/imagen?v=${version}`;

export function origenImagenSlide(s: FuenteImagenSlide): OrigenImagenSlide | null {
  if (s.imagenVersion !== null) return 'subida';
  return s.imagenEnlace ? 'enlace' : null;
}

/** Lo que ve el público (y el admin) en `imagen`: la ruta de la foto subida, el enlace tal cual o `null`. */
export function imagenSlide(s: FuenteImagenSlide): string | null {
  if (s.imagenVersion !== null) return rutaImagenSlide(s.id, s.imagenVersion);
  return s.imagenEnlace || null;
}
