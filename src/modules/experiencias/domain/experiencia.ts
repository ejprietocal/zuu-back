import { DIAS_SEMANA, type DiaSemana } from '../../../common/types/dominio.js';
import { esEnteroEnRango, esUrlWeb, limpiar, limpiarOpcional, listaLimpia, numeroOpcional } from './campos.js';
import { esFechaDia } from './fechas.js';
import {
  CATEGORIAS_EXPERIENCIA,
  UNIDADES_PRECIO_EXPERIENCIA,
  type CategoriaExperiencia,
  type UnidadPrecioExperiencia,
} from './vocabularios.js';

/*
 * Reglas de una experiencia: puras, con prueba unitaria. Las usan A5/A6 (dueño) y M6/M7 (admin).
 * Contrato: docs/contrato-experiencias.md §3 y `CambiosExperiencia` en zuu-front/src/app/core/models/experiencias.ts.
 */

export const TITULO_MIN = 3;
export const TITULO_MAX = 100;
export const RESUMEN_MAX = 200;
export const DESCRIPCION_MAX = 2000;
export const PRECIO_MAX = 50_000_000;
export const DURACION_MIN = 15;
export const DURACION_MAX = 2880;
export const CAPACIDAD_MAX = 500;
export const EDAD_MAX = 99;
export const ITEMS_MAX = 15;
export const ITEM_MIN = 2;
export const ITEM_MAX = 60;
export const RECOMENDACIONES_MAX = 1000;
export const URL_MAX = 500;
export const GALERIA_MAX = 8;
export const VIDEO_MAX = 300;
export const PROMOCION_MAX = 140;

export const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Cuerpo del PUT/POST ya parseado. Espejo de `CambiosExperiencia` (+ `destacada` solo para el admin). */
export interface ExperienciaEntrada {
  titulo: string;
  categoria: CategoriaExperiencia;
  resumen: string;
  descripcion: string;
  precio: number | null;
  unidadPrecio: UnidadPrecioExperiencia;
  duracionMinutos: number | null;
  capacidadMaxima: number;
  edadMinima: number | null;
  dias: DiaSemana[];
  horaInicio: string | null;
  horaFin: string | null;
  incluye: string[];
  noIncluye: string[];
  recomendaciones: string;
  imagen: string | null;
  galeria: string[];
  videoUrl: string | null;
  promocion: string | null;
  promocionHasta: string | null;
  activa: boolean;
}

/** Los días sin repetidos y en el orden canónico (lun…dom). Un valor que no es día se conserva para que la validación lo rechace. */
function ordenarDias(dias: readonly string[]): DiaSemana[] {
  const unicos = [...new Set(dias)];
  const validos = DIAS_SEMANA.filter((d) => unicos.includes(d));
  const invalidos = unicos.filter((d) => !(DIAS_SEMANA as readonly string[]).includes(d));
  return [...validos, ...invalidos] as DiaSemana[];
}

/**
 * Forma canónica antes de validar y guardar: textos recortados; opcionales vacíos como `null`; días únicos y ordenados;
 * listas sin vacíos ni repetidos; y la fecha de la promoción solo si hay promoción. No muta la entrada.
 */
export function normalizarExperiencia(e: ExperienciaEntrada): ExperienciaEntrada {
  const promocion = limpiarOpcional(e.promocion);
  const horaInicio = limpiarOpcional(e.horaInicio);
  const horaFin = limpiarOpcional(e.horaFin);
  return {
    titulo: limpiar(e.titulo),
    categoria: e.categoria,
    resumen: limpiar(e.resumen),
    descripcion: limpiar(e.descripcion),
    precio: numeroOpcional(e.precio),
    unidadPrecio: e.unidadPrecio,
    duracionMinutos: numeroOpcional(e.duracionMinutos),
    capacidadMaxima: e.capacidadMaxima,
    edadMinima: numeroOpcional(e.edadMinima),
    dias: ordenarDias(Array.isArray(e.dias) ? e.dias.map(limpiar) : []),
    horaInicio,
    horaFin,
    incluye: listaLimpia(e.incluye),
    noIncluye: listaLimpia(e.noIncluye),
    recomendaciones: limpiar(e.recomendaciones),
    imagen: limpiarOpcional(e.imagen),
    galeria: listaLimpia(e.galeria),
    videoUrl: limpiarOpcional(e.videoUrl),
    promocion,
    promocionHasta: promocion ? limpiarOpcional(e.promocionHasta) : null,
    activa: e.activa,
  };
}

/** Valida una experiencia YA normalizada y devuelve los errores por campo (vacío = válida). */
export function validarExperiencia(e: ExperienciaEntrada): Record<string, string> {
  const errores: Record<string, string> = {};

  if (e.titulo.length < TITULO_MIN || e.titulo.length > TITULO_MAX)
    errores['titulo'] = `Escribe el título (de ${TITULO_MIN} a ${TITULO_MAX} caracteres)`;
  if (!(CATEGORIAS_EXPERIENCIA as readonly string[]).includes(e.categoria))
    errores['categoria'] = 'Elige un tipo de experiencia';
  if (e.resumen.length > RESUMEN_MAX) errores['resumen'] = `Máximo ${RESUMEN_MAX} caracteres`;
  if (e.descripcion.length > DESCRIPCION_MAX) errores['descripcion'] = `Máximo ${DESCRIPCION_MAX} caracteres`;

  if (e.precio !== null && !esEnteroEnRango(e.precio, 0, PRECIO_MAX))
    errores['precio'] = 'Escribe un valor en pesos entre 0 y 50.000.000 (sin decimales)';
  if (!(UNIDADES_PRECIO_EXPERIENCIA as readonly string[]).includes(e.unidadPrecio))
    errores['unidadPrecio'] = 'Elige si el precio es por persona, por noche o por grupo';
  if (e.duracionMinutos !== null && !esEnteroEnRango(e.duracionMinutos, DURACION_MIN, DURACION_MAX))
    errores['duracionMinutos'] = `La duración va de ${DURACION_MIN} minutos a ${DURACION_MAX / 60} horas`;
  if (!esEnteroEnRango(e.capacidadMaxima, 1, CAPACIDAD_MAX))
    errores['capacidadMaxima'] = `La capacidad va de 1 a ${CAPACIDAD_MAX} personas`;
  if (e.edadMinima !== null && !esEnteroEnRango(e.edadMinima, 0, EDAD_MAX))
    errores['edadMinima'] = `La edad mínima va de 0 a ${EDAD_MAX} años`;

  if (e.dias.length > 7 || e.dias.some((d) => !(DIAS_SEMANA as readonly string[]).includes(d)))
    errores['dias'] = 'Elige días de la semana válidos';

  const horaIniOk = e.horaInicio === null || HORA_VALIDA.test(e.horaInicio);
  const horaFinOk = e.horaFin === null || HORA_VALIDA.test(e.horaFin);
  if (!horaIniOk) errores['horaInicio'] = 'Usa el formato HH:MM (24 horas)';
  if (!horaFinOk) errores['horaFin'] = 'Usa el formato HH:MM (24 horas)';
  if (horaIniOk && horaFinOk) {
    if ((e.horaInicio === null) !== (e.horaFin === null)) {
      errores[e.horaInicio === null ? 'horaInicio' : 'horaFin'] = 'Indica la hora de inicio y la de fin juntas';
    } else if (e.horaInicio !== null && e.horaFin !== null && e.horaFin <= e.horaInicio) {
      errores['horaFin'] = 'La hora de fin debe ser posterior a la de inicio';
    }
  }

  for (const [campo, lista] of [
    ['incluye', e.incluye],
    ['noIncluye', e.noIncluye],
  ] as const) {
    if (lista.length > ITEMS_MAX) errores[campo] = `Máximo ${ITEMS_MAX} elementos`;
    lista.forEach((t, i) => {
      if (t.length < ITEM_MIN || t.length > ITEM_MAX)
        errores[`${campo}.${i}`] = `De ${ITEM_MIN} a ${ITEM_MAX} caracteres`;
    });
  }
  if (e.recomendaciones.length > RECOMENDACIONES_MAX)
    errores['recomendaciones'] = `Máximo ${RECOMENDACIONES_MAX} caracteres`;

  if (e.imagen !== null && !esUrlWeb(e.imagen, URL_MAX))
    errores['imagen'] = 'Escribe una dirección web válida (http:// o https://)';
  if (e.galeria.length > GALERIA_MAX) errores['galeria'] = `Máximo ${GALERIA_MAX} fotos`;
  e.galeria.forEach((u, i) => {
    if (!esUrlWeb(u, URL_MAX)) errores[`galeria.${i}`] = 'Escribe una dirección web válida (http:// o https://)';
  });
  if (e.videoUrl !== null && !esUrlWeb(e.videoUrl, VIDEO_MAX, true))
    errores['videoUrl'] = 'Escribe una dirección web que empiece por https://';

  if (e.promocion !== null && e.promocion.length > PROMOCION_MAX)
    errores['promocion'] = `Máximo ${PROMOCION_MAX} caracteres`;
  if (e.promocionHasta !== null && !esFechaDia(e.promocionHasta))
    errores['promocionHasta'] = 'Usa el formato AAAA-MM-DD';

  return errores;
}
