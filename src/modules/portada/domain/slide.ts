/**
 * Reglas de las diapositivas del carrusel de la portada (migración 0011). Funciones puras, con prueba unitaria.
 *
 * El DTO solo garantiza la FORMA (texto, booleano, topes que protegen al servidor); aquí se normaliza (recorta, quita bytes
 * NUL, vacío → sin valor) y se valida con los mensajes exactos que muestra el front. La base impone los mismos límites con
 * CHECK. En un PATCH se valida el RESULTADO (lo guardado + los cambios): así el botón queda siempre completo o sin botón.
 */
import { esUrlWeb } from '../../../common/utils/url.js';

export const TITULO_MAX = 80;
export const TITULO_DESTACADO_MAX = 60;
export const DESCRIPCION_MAX = 240;
export const TEXTO_BOTON_MAX = 30;
export const ENLACE_BOTON_MAX = 300;
/** Máximo de diapositivas de la portada (la base lo impone con `orden BETWEEN 1 AND 10` + UNIQUE). */
export const MAX_SLIDES = 10;
export const INTERVALO_MIN = 3;
export const INTERVALO_MAX = 30;

/** Textos de `detalles` (contrato con el front). */
export const MENSAJES_SLIDE = {
  tituloFalta: 'Escribe el título',
  maximo: (n: number): string => `Máximo ${n} caracteres`,
  enlaceFormato:
    'Escribe una ruta de Zu Agro que empiece por / (como /buscar) o una dirección web con http:// o https://',
  faltaEnlace: 'Escribe también el enlace del botón',
  faltaTexto: 'Escribe también el texto del botón',
  intervalo: `El intervalo va de ${INTERVALO_MIN} a ${INTERVALO_MAX} segundos`,
  booleano: 'Debe ser verdadero o falso',
  ordenRepetidas: 'Hay diapositivas repetidas en la lista',
  ordenDesconocidas: 'La lista trae diapositivas que no existen',
  ordenFaltantes: 'Faltan diapositivas: manda el orden de todas',
} as const;

/** Lo que se guarda de una diapositiva (sin el orden ni la foto). */
export interface ContenidoSlide {
  titulo: string;
  /** Segunda línea del título (resaltada); `null` = sin segunda línea. */
  tituloDestacado: string | null;
  /** `''` = sin descripción. */
  descripcion: string;
  /** Botón: los dos o ninguno (`null`). */
  textoBoton: string | null;
  enlaceBoton: string | null;
  activo: boolean;
}

/**
 * Cuerpo de `POST`/`PATCH /admin/portada/slides` ya con forma (los DTO lo cumplen estructuralmente). `undefined` = no viene
 * (en un PATCH, se conserva lo guardado); `null` o `''` = vaciar.
 */
export interface CambiosSlide {
  titulo?: string | null;
  tituloDestacado?: string | null;
  descripcion?: string | null;
  textoBoton?: string | null;
  enlaceBoton?: string | null;
  activo?: boolean | null;
}

const CAMPOS: readonly (keyof CambiosSlide)[] = [
  'titulo',
  'tituloDestacado',
  'descripcion',
  'textoBoton',
  'enlaceBoton',
  'activo',
];

/** ¿Trae al menos un campo? (Un PATCH vacío es `SIN_CAMBIOS`.) */
export const hayCambios = (c: CambiosSlide): boolean => CAMPOS.some((campo) => c[campo] !== undefined);

/** Diapositiva vacía sobre la que se aplica un `POST` (activa por defecto). */
export const SLIDE_NUEVO: Readonly<ContenidoSlide> = {
  titulo: '',
  tituloDestacado: null,
  descripcion: '',
  textoBoton: null,
  enlaceBoton: null,
  activo: true,
};

/** Texto recortado y sin bytes NUL (PostgreSQL no los acepta). `null`, `undefined` o algo que no es texto → `''`. */
const limpiar = (valor: unknown): string => (typeof valor === 'string' ? valor.replaceAll('\u0000', '').trim() : '');
/** Texto opcional: vacío → `null`. */
const opcional = (valor: unknown): string | null => limpiar(valor) || null;

/** Aplica los cambios sobre `base` (lo guardado o `SLIDE_NUEVO`), normalizados. No valida. */
export function aplicarCambios(base: ContenidoSlide, c: CambiosSlide): ContenidoSlide {
  return {
    titulo: c.titulo === undefined ? base.titulo : limpiar(c.titulo),
    tituloDestacado: c.tituloDestacado === undefined ? base.tituloDestacado : opcional(c.tituloDestacado),
    descripcion: c.descripcion === undefined ? base.descripcion : limpiar(c.descripcion),
    textoBoton: c.textoBoton === undefined ? base.textoBoton : opcional(c.textoBoton),
    enlaceBoton: c.enlaceBoton === undefined ? base.enlaceBoton : opcional(c.enlaceBoton),
    // `null` no es un booleano: se deja tal cual para que la validación lo rechace.
    activo: c.activo === undefined ? base.activo : (c.activo as boolean),
  };
}

/**
 * Ruta interna del front: empieza por `/`, sin `//` ni `/\` al inicio (el navegador los trataría como otro dominio) y sin
 * barras invertidas, espacios ni caracteres de control. `/` sola (la portada) vale.
 */
const RUTA_INTERNA = /^\/(?:[^/\\\s\p{Cc}][^\\\s\p{Cc}]*)?$/u;
const ESPACIO_O_CONTROL = /[\s\p{Cc}]/u;

/**
 * Enlace del botón: una ruta interna (`/buscar?q=huevo`, `/profesionales`) o una dirección web `http://`/`https://` válida
 * (`esUrlWeb`, con el esquema en minúsculas: así lo exige el CHECK de la base). Hasta 300 caracteres.
 */
export function esEnlaceBoton(valor: string): boolean {
  if (valor.length === 0 || valor.length > ENLACE_BOTON_MAX || ESPACIO_O_CONTROL.test(valor)) return false;
  if (valor.startsWith('/')) return RUTA_INTERNA.test(valor);
  return /^https?:\/\//.test(valor) && esUrlWeb(valor, ENLACE_BOTON_MAX);
}

/** Errores por campo de una diapositiva ya normalizada (vacío = válida). */
export function validarSlide(s: ContenidoSlide): Record<string, string> {
  const errores: Record<string, string> = {};
  if (!s.titulo) errores['titulo'] = MENSAJES_SLIDE.tituloFalta;
  else if (s.titulo.length > TITULO_MAX) errores['titulo'] = MENSAJES_SLIDE.maximo(TITULO_MAX);
  if (s.tituloDestacado !== null && s.tituloDestacado.length > TITULO_DESTACADO_MAX)
    errores['tituloDestacado'] = MENSAJES_SLIDE.maximo(TITULO_DESTACADO_MAX);
  if (s.descripcion.length > DESCRIPCION_MAX) errores['descripcion'] = MENSAJES_SLIDE.maximo(DESCRIPCION_MAX);
  if (s.textoBoton !== null && s.textoBoton.length > TEXTO_BOTON_MAX)
    errores['textoBoton'] = MENSAJES_SLIDE.maximo(TEXTO_BOTON_MAX);
  if (s.enlaceBoton !== null) {
    if (s.enlaceBoton.length > ENLACE_BOTON_MAX) errores['enlaceBoton'] = MENSAJES_SLIDE.maximo(ENLACE_BOTON_MAX);
    else if (!esEnlaceBoton(s.enlaceBoton)) errores['enlaceBoton'] = MENSAJES_SLIDE.enlaceFormato;
  }
  // El botón va completo o no va.
  if (s.textoBoton !== null && s.enlaceBoton === null) errores['enlaceBoton'] = MENSAJES_SLIDE.faltaEnlace;
  if (s.enlaceBoton !== null && s.textoBoton === null) errores['textoBoton'] = MENSAJES_SLIDE.faltaTexto;
  if (typeof s.activo !== 'boolean') errores['activo'] = MENSAJES_SLIDE.booleano;
  return errores;
}

/**
 * Error de `PUT /admin/portada/orden`: la lista debe ser EXACTAMENTE el conjunto de diapositivas existentes (sin repetidas,
 * extrañas ni faltantes). Devuelve el mensaje para `detalles.ids` o `null` si la lista es válida.
 */
export function errorDeOrden(ids: readonly string[], existentes: readonly string[]): string | null {
  const normalizar = (id: string): string => id.toLowerCase();
  const pedidos = ids.map(normalizar);
  const conocidos = new Set(existentes.map(normalizar));
  if (new Set(pedidos).size !== pedidos.length) return MENSAJES_SLIDE.ordenRepetidas;
  if (pedidos.some((id) => !conocidos.has(id))) return MENSAJES_SLIDE.ordenDesconocidas;
  if (pedidos.length !== conocidos.size) return MENSAJES_SLIDE.ordenFaltantes;
  return null;
}
