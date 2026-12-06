import type { OrigenImagenSlide } from '../domain/imagen-slide.js';

/*
 * Respuestas del carrusel de la portada. Claves en camelCase; las nulas viajan siempre con `null` (no se omiten). Son clases
 * planas sin decoradores: el plugin de Swagger (nest-cli.json) las documenta con su JSDoc.
 */

/** Diapositiva tal como la ve el público (`GET /portada`). */
export class SlidePublicoDto {
  id: string;
  /** Primera línea del título. */
  titulo: string;
  /** Segunda línea del título, que el front pinta resaltada (verde claro); `null` si no tiene. */
  tituloDestacado: string | null;
  /** Puede ser `''`. */
  descripcion: string;
  /** Texto del botón; `null` = sin botón (entonces `enlaceBoton` también es `null`). */
  textoBoton: string | null;
  /** Ruta del front (empieza por `/`) o dirección `http(s)://`; `null` = sin botón. */
  enlaceBoton: string | null;
  /**
   * Foto de fondo: la ruta de la foto subida por el administrador (`/api/v1/portada/slides/{id}/imagen?v={version}`, desde
   * la raíz del dominio de la API), si no, el enlace guardado (http/https) tal cual, y `null` si no tiene foto.
   */
  imagen: string | null;
}

/** `GET /portada`: configuración del carrusel y SOLO las diapositivas activas, en orden. */
export class PortadaPublicaDto {
  /** Cada cuántos segundos pasa a la siguiente diapositiva (3 a 30). */
  intervaloSegundos: number;
  /** `true`: avanza solo. */
  autoplay: boolean;
  slides: SlidePublicoDto[];
}

/** Diapositiva en el panel del administrador: lo público más orden, estado, origen de la foto y fechas. */
export class SlideAdminDto extends SlidePublicoDto {
  /** Posición, 1..n sin huecos (la primera es la 1). */
  orden: number;
  /** `false` = oculta en la portada pública. */
  activo: boolean;
  /** `subida` (la subió el administrador), `enlace` (URL guardada, p. ej. las de la demostración) o `null` (sin foto). */
  origenImagen: OrigenImagenSlide | null;
  /** Solo con foto subida: tipo detectado por los bytes (`image/jpeg`, `image/png` o `image/webp`). */
  imagenTipo: string | null;
  /** Solo con foto subida: peso en bytes. */
  imagenBytes: number | null;
  /** Solo con foto subida: cuándo se subió (ISO 8601 con zona). */
  imagenActualizadaEn: string | null;
  /** ISO 8601 con zona. */
  creadoEn: string;
  /** ISO 8601 con zona (cambia también al reordenar). */
  actualizadoEn: string;
}

/** `GET /admin/portada`: configuración y TODAS las diapositivas (activas e inactivas), en orden. */
export class PortadaAdminDto {
  /** Cada cuántos segundos pasa a la siguiente diapositiva (3 a 30). */
  intervaloSegundos: number;
  /** `true`: avanza solo. */
  autoplay: boolean;
  slides: SlideAdminDto[];
}
