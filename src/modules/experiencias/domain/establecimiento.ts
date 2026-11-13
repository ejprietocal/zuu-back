import { esUuid, slugificar } from '../../../common/utils/texto.js';
import {
  emailValido,
  esUrlWeb,
  instagramValido,
  limpiar,
  limpiarOpcional,
  listaLimpia,
  normalizarInstagram,
  normalizarWhatsapp,
  numeroOpcional,
  telefonoValido,
  whatsappValido,
} from './campos.js';
import { TIPOS_ESTABLECIMIENTO, type TipoEstablecimiento } from './vocabularios.js';

/*
 * Reglas del establecimiento: puras (sin Nest ni base de datos), con prueba unitaria. Las usan el PUT del dueño (A2) y del
 * admin (M3/M4) —`normalizarEstablecimiento` + `validarEstablecimiento`—, la publicación (`faltantesDeEstablecimiento`,
 * invariante I1) y el slug. Contrato: docs/contrato-experiencias.md §3.
 */

export const NOMBRE_MIN = 3;
export const NOMBRE_MAX = 80;
export const RESUMEN_MAX = 160;
export const DESCRIPCION_MAX = 2000;
export const DIRECCION_MAX = 160;
export const EMAIL_MAX = 120;
export const SITIO_WEB_MAX = 200;
export const HORARIO_MAX = 120;
export const SERVICIOS_MAX = 12;
export const SERVICIO_MIN = 2;
export const SERVICIO_MAX = 40;
export const URL_IMAGEN_MAX = 500;
export const GALERIA_MAX = 12;
export const CONDICIONES_MAX = 2000;
export const BIOSEGURIDAD_MAX = 1000;
export const MOTIVO_MIN = 5;
export const MOTIVO_MAX = 300;

/** Mínimos para poder publicar (completitud). */
export const DESCRIPCION_MIN_PUBLICAR = 40;
export const CONDICIONES_MIN_PUBLICAR = 20;

/** Cuerpo del PUT ya parseado (`CambiosEstablecimientoDto` lo cumple estructuralmente). Espejo de `CambiosEstablecimiento` del front. */
export interface EstablecimientoEntrada {
  nombre: string;
  tipo: TipoEstablecimiento;
  resumen: string;
  descripcion: string;
  municipioId: string;
  direccion: string;
  lat: number | null;
  lng: number | null;
  telefono: string | null;
  whatsapp: string | null;
  emailContacto: string | null;
  sitioWeb: string | null;
  instagram: string | null;
  horarioAtencion: string;
  servicios: string[];
  imagen: string | null;
  galeria: string[];
  condiciones: string;
  bioseguridad: string;
}

/**
 * Deja el cuerpo en su forma canónica antes de validarlo y guardarlo: textos recortados, opcionales vacíos como `null`,
 * WhatsApp solo con dígitos (`573…`), Instagram sin `@`, listas sin vacíos ni repetidos y el id del municipio en minúsculas.
 * No muta la entrada.
 */
export function normalizarEstablecimiento(e: EstablecimientoEntrada): EstablecimientoEntrada {
  return {
    nombre: limpiar(e.nombre),
    tipo: e.tipo,
    resumen: limpiar(e.resumen),
    descripcion: limpiar(e.descripcion),
    municipioId: limpiar(e.municipioId).toLowerCase(),
    direccion: limpiar(e.direccion),
    lat: numeroOpcional(e.lat),
    lng: numeroOpcional(e.lng),
    telefono: limpiarOpcional(e.telefono),
    whatsapp: normalizarWhatsapp(e.whatsapp),
    emailContacto: limpiarOpcional(e.emailContacto),
    sitioWeb: limpiarOpcional(e.sitioWeb),
    instagram: normalizarInstagram(e.instagram),
    horarioAtencion: limpiar(e.horarioAtencion),
    servicios: listaLimpia(e.servicios),
    imagen: limpiarOpcional(e.imagen),
    galeria: listaLimpia(e.galeria),
    condiciones: limpiar(e.condiciones),
    bioseguridad: limpiar(e.bioseguridad),
  };
}

/**
 * Valida un establecimiento YA normalizado y devuelve los errores por campo (vacío = válido). Los mensajes son los que
 * muestra el front. La existencia del municipio la comprueba el servicio contra la base.
 */
export function validarEstablecimiento(e: EstablecimientoEntrada): Record<string, string> {
  const errores: Record<string, string> = {};

  if (e.nombre.length < NOMBRE_MIN || e.nombre.length > NOMBRE_MAX)
    errores['nombre'] = `Escribe el nombre (de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres)`;
  if (!(TIPOS_ESTABLECIMIENTO as readonly string[]).includes(e.tipo))
    errores['tipo'] = 'Elige un tipo de establecimiento';
  if (e.resumen.length > RESUMEN_MAX) errores['resumen'] = `Máximo ${RESUMEN_MAX} caracteres`;
  if (e.descripcion.length > DESCRIPCION_MAX) errores['descripcion'] = `Máximo ${DESCRIPCION_MAX} caracteres`;
  if (!esUuid(e.municipioId)) errores['municipioId'] = 'Elige un municipio';
  if (e.direccion.length > DIRECCION_MAX) errores['direccion'] = `Máximo ${DIRECCION_MAX} caracteres`;

  if ((e.lat === null) !== (e.lng === null)) {
    errores['lat'] = 'Indica la latitud y la longitud juntas';
    errores['lng'] = 'Indica la latitud y la longitud juntas';
  } else if (e.lat !== null && e.lng !== null) {
    if (e.lat < -90 || e.lat > 90) errores['lat'] = 'La latitud va de -90 a 90';
    if (e.lng < -180 || e.lng > 180) errores['lng'] = 'La longitud va de -180 a 180';
  }

  if (e.telefono !== null && !telefonoValido(e.telefono))
    errores['telefono'] = 'Escribe un teléfono válido, por ejemplo 607 555 0100';
  if (e.whatsapp !== null && !whatsappValido(e.whatsapp))
    errores['whatsapp'] = 'Escribe un celular colombiano para WhatsApp, por ejemplo 300 123 4567';
  if (e.emailContacto !== null && (e.emailContacto.length > EMAIL_MAX || !emailValido(e.emailContacto)))
    errores['emailContacto'] = 'Escribe un correo válido';
  if (e.sitioWeb !== null && !esUrlWeb(e.sitioWeb, SITIO_WEB_MAX))
    errores['sitioWeb'] = 'Escribe una dirección web que empiece por http:// o https://';
  if (e.instagram !== null && !instagramValido(e.instagram))
    errores['instagram'] = 'Usa solo letras, números, puntos y guiones bajos (máximo 30)';
  if (e.horarioAtencion.length > HORARIO_MAX) errores['horarioAtencion'] = `Máximo ${HORARIO_MAX} caracteres`;

  if (e.servicios.length > SERVICIOS_MAX) errores['servicios'] = `Máximo ${SERVICIOS_MAX} servicios`;
  e.servicios.forEach((s, i) => {
    if (s.length < SERVICIO_MIN || s.length > SERVICIO_MAX)
      errores[`servicios.${i}`] = `De ${SERVICIO_MIN} a ${SERVICIO_MAX} caracteres`;
  });

  if (e.imagen !== null && !esUrlWeb(e.imagen, URL_IMAGEN_MAX))
    errores['imagen'] = 'Escribe una dirección web válida (http:// o https://)';
  if (e.galeria.length > GALERIA_MAX) errores['galeria'] = `Máximo ${GALERIA_MAX} fotos`;
  e.galeria.forEach((u, i) => {
    if (!esUrlWeb(u, URL_IMAGEN_MAX)) errores[`galeria.${i}`] = 'Escribe una dirección web válida (http:// o https://)';
  });

  if (e.condiciones.length > CONDICIONES_MAX) errores['condiciones'] = `Máximo ${CONDICIONES_MAX} caracteres`;
  if (e.bioseguridad.length > BIOSEGURIDAD_MAX) errores['bioseguridad'] = `Máximo ${BIOSEGURIDAD_MAX} caracteres`;

  return errores;
}

// ───────────── completitud (§3.2 del contrato) ─────────────

/** Claves de lo que puede faltar para publicar, en el orden en que se informan. */
export const CLAVES_FALTANTES = [
  'resumen',
  'descripcion',
  'telefono_o_whatsapp',
  'condiciones',
  'bioseguridad',
  'experiencias',
] as const;
export type ClaveFaltante = (typeof CLAVES_FALTANTES)[number];

/** Mensajes de `detalles` en `PERFIL_INCOMPLETO` (el front los muestra tal cual). */
export const MENSAJE_FALTANTE: Record<ClaveFaltante, string> = {
  resumen: 'Escribe un resumen corto para la tarjeta del catálogo',
  descripcion: `La descripción debe tener al menos ${DESCRIPCION_MIN_PUBLICAR} caracteres`,
  telefono_o_whatsapp: 'Agrega un teléfono o un WhatsApp de contacto',
  condiciones: `Cuenta los precios, condiciones, restricciones y responsabilidades (mínimo ${CONDICIONES_MIN_PUBLICAR} caracteres)`,
  bioseguridad: 'Indica las zonas autorizadas y los protocolos de bioseguridad para visitantes',
  experiencias: 'Publica al menos una experiencia activa',
};

/** Lo que hace falta saber de un establecimiento para decidir si está completo. */
export interface DatosDeCompletitud {
  tipo: string;
  resumen: string;
  descripcion: string;
  telefono: string | null;
  whatsapp: string | null;
  condiciones: string;
  bioseguridad: string;
  experienciasActivas: number;
}

/** Lo que falta para publicar, en el orden de `CLAVES_FALTANTES`. Vacío = completo. */
export function faltantesDeEstablecimiento(d: DatosDeCompletitud): ClaveFaltante[] {
  const faltan = new Set<ClaveFaltante>();
  if (!d.resumen.trim()) faltan.add('resumen');
  if (d.descripcion.trim().length < DESCRIPCION_MIN_PUBLICAR) faltan.add('descripcion');
  if (!d.telefono?.trim() && !d.whatsapp?.trim()) faltan.add('telefono_o_whatsapp');
  if (d.condiciones.trim().length < CONDICIONES_MIN_PUBLICAR) faltan.add('condiciones');
  if (d.tipo === 'finca_productiva' && !d.bioseguridad.trim()) faltan.add('bioseguridad');
  if (d.experienciasActivas < 1) faltan.add('experiencias');
  return CLAVES_FALTANTES.filter((c) => faltan.has(c));
}

export interface CompletitudDto {
  completo: boolean;
  faltantes: string[];
}

export function completitudDe(d: DatosDeCompletitud): CompletitudDto {
  const faltantes = faltantesDeEstablecimiento(d);
  return { completo: faltantes.length === 0, faltantes };
}

/** `detalles` de `PERFIL_INCOMPLETO`: clave → mensaje. */
export const detallesDeFaltantes = (faltantes: readonly string[]): Record<string, string> =>
  Object.fromEntries(faltantes.map((c) => [c, MENSAJE_FALTANTE[c as ClaveFaltante] ?? 'Falta información']));

// ───────────── slug (§3.7) ─────────────

const SLUG_MAX = 60;

/** `Finca Cafetera «La Aurora»` → `finca-cafetera-la-aurora` (sin tildes, máx. 60). */
export function slugDeNombre(nombre: string): string {
  const base = slugificar(nombre).slice(0, SLUG_MAX).replace(/-+$/, '');
  return base || 'establecimiento';
}

/** El primer slug libre: `base`, `base-2`, `base-3`… (los `existentes` ya en uso). */
export function siguienteSlug(base: string, existentes: ReadonlySet<string>): string {
  if (!existentes.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidato = `${base}-${n}`;
    if (!existentes.has(candidato)) return candidato;
  }
}
