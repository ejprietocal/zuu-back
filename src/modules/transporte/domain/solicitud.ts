import { esEnteroEnRango, limpiar, telefonoValido } from '../../experiencias/domain/campos.js';
import { esFechaDia } from '../../experiencias/domain/fechas.js';
import { esUuid } from '../../../common/utils/texto.js';
import { esDe, TIPOS_CARGA, type TipoCarga } from './vocabularios.js';

/*
 * Reglas de la solicitud de flete de un visitante SIN cuenta (contrato de transporte, §5). Puras, con prueba unitaria. El
 * servicio comprueba aparte que el origen y el destino existan en el catálogo de municipios.
 */

export const NOMBRE_MIN = 2;
export const NOMBRE_MAX = 80;
export const PESO_MAX = 100_000;
export const NOTAS_MAX = 1000;
export const NOTA_INTERNA_MAX = 500;
/** Hasta cuántos días adelante se acepta la fecha del viaje. */
export const DIAS_MAX_ADELANTE = 365;

/** Cuerpo de `POST /transporte/transportadores/:slug/solicitudes` ya parseado. */
export interface SolicitudFleteEntrada {
  nombre: string;
  telefono: string;
  origenMunicipioId: string;
  destinoMunicipioId: string;
  fecha: string;
  tipoCarga: TipoCarga;
  pesoKg: number | null;
  notas: string;
  aceptaDatos: boolean;
}

export interface SolicitudFleteCruda {
  nombre?: unknown;
  telefono?: unknown;
  origenMunicipioId?: unknown;
  destinoMunicipioId?: unknown;
  fecha?: unknown;
  tipoCarga?: unknown;
  pesoKg?: unknown;
  notas?: unknown;
  aceptaDatos?: unknown;
}

export function normalizarSolicitudFlete(s: SolicitudFleteCruda): SolicitudFleteEntrada {
  return {
    nombre: limpiar(s.nombre).replace(/\s+/g, ' '),
    telefono: limpiar(s.telefono),
    origenMunicipioId: limpiar(s.origenMunicipioId).toLowerCase(),
    destinoMunicipioId: limpiar(s.destinoMunicipioId).toLowerCase(),
    fecha: limpiar(s.fecha),
    tipoCarga: limpiar(s.tipoCarga) as TipoCarga,
    pesoKg: typeof s.pesoKg === 'number' && Number.isFinite(s.pesoKg) ? s.pesoKg : null,
    notas: limpiar(s.notas),
    aceptaDatos: s.aceptaDatos === true,
  };
}

/** `AAAA-MM-DD` + `dias` (calendario, sin zona horaria). */
export function sumarDiasAFecha(dia: string, dias: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Errores por campo de una solicitud ya normalizada (vacío = válida). `hoy` es `AAAA-MM-DD` en hora de Colombia. */
export function validarSolicitudFlete(s: SolicitudFleteEntrada, hoy: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (s.nombre.length < NOMBRE_MIN || s.nombre.length > NOMBRE_MAX)
    e['nombre'] = `Escribe tu nombre (de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres)`;
  if (!telefonoValido(s.telefono)) e['telefono'] = 'Escribe un teléfono válido, por ejemplo 300 123 4567';
  if (!esUuid(s.origenMunicipioId)) e['origenMunicipioId'] = 'Elige el municipio de origen';
  if (!esUuid(s.destinoMunicipioId)) e['destinoMunicipioId'] = 'Elige el municipio de destino';
  if (!s.fecha) e['fecha'] = 'Indica la fecha del viaje';
  else if (!esFechaDia(s.fecha)) e['fecha'] = 'Usa el formato AAAA-MM-DD';
  else if (s.fecha < hoy) e['fecha'] = 'La fecha no puede ser anterior a hoy';
  else if (s.fecha > sumarDiasAFecha(hoy, DIAS_MAX_ADELANTE)) e['fecha'] = 'Elige una fecha dentro del próximo año';
  if (!esDe(TIPOS_CARGA, s.tipoCarga)) e['tipoCarga'] = 'Elige el tipo de carga';
  if (s.pesoKg !== null && !esEnteroEnRango(s.pesoKg, 1, PESO_MAX))
    e['pesoKg'] = `Indica el peso en kilos, entre 1 y ${PESO_MAX.toLocaleString('es-CO')}`;
  if (s.notas.length > NOTAS_MAX) e['notas'] = `Máximo ${NOTAS_MAX} caracteres`;
  if (!s.aceptaDatos) e['aceptaDatos'] = 'Debes autorizar el tratamiento de tus datos para enviar la solicitud';
  return e;
}
