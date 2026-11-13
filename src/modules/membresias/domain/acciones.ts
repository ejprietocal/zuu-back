import { limpiar } from './campos.js';
import type { EstadoAlmacenado } from './vocabularios.js';

/*
 * Reglas de las solicitudes del usuario y de las acciones del admin sobre una membresía. Puras, con prueba unitaria.
 * Contrato: docs/contrato-membresias.md §2 R2–R5.
 */

export const MENSAJE_SOLICITUD_MAX = 300;
export const MOTIVO_MIN = 5;
export const MOTIVO_MAX = 300;
export const NOTA_ADMIN_MAX = 500;

export const normalizarMensaje = (mensaje: unknown): string => limpiar(mensaje);

/** Errores del mensaje opcional de una solicitud (vacío = válido). */
export function validarMensajeSolicitud(mensaje: string): Record<string, string> {
  return mensaje.length > MENSAJE_SOLICITUD_MAX ? { mensaje: `Máximo ${MENSAJE_SOLICITUD_MAX} caracteres` } : {};
}

/** Errores de un motivo de rechazo o cancelación (obligatorio, de 5 a 300 caracteres). */
export function validarMotivo(motivo: string): Record<string, string> {
  return motivo.length < MOTIVO_MIN || motivo.length > MOTIVO_MAX
    ? { motivo: `Explica el motivo (de ${MOTIVO_MIN} a ${MOTIVO_MAX} caracteres)` }
    : {};
}

export function validarNota(nota: string): Record<string, string> {
  return nota.length > NOTA_ADMIN_MAX ? { nota: `Máximo ${NOTA_ADMIN_MAX} caracteres` } : {};
}

/** Qué se puede hacer con una membresía según su estado ALMACENADO. */
export type Operacion = 'aprobar' | 'rechazar' | 'cancelar' | 'pago';

const PERMITIDO: Record<Operacion, EstadoAlmacenado> = {
  aprobar: 'solicitada',
  rechazar: 'solicitada',
  // Cancelar y renovar solo tienen sentido sobre una membresía que fue aprobada (aunque su vigencia haya terminado).
  cancelar: 'activa',
  pago: 'activa',
};

export const operacionPermitida = (estado: EstadoAlmacenado, operacion: Operacion): boolean =>
  PERMITIDO[operacion] === estado;

/** Mensaje de `ESTADO_INVALIDO` según lo que se intentó y el estado que tiene la membresía. */
export function mensajeEstadoInvalido(operacion: Operacion, estado: EstadoAlmacenado): string {
  const ahora: Record<EstadoAlmacenado, string> = {
    solicitada: 'sigue solicitada',
    activa: 'ya está activa',
    rechazada: 'fue rechazada',
    cancelada: 'fue cancelada',
  };
  switch (operacion) {
    case 'aprobar':
      return `Solo se puede aprobar una solicitud pendiente: esta membresía ${ahora[estado]}.`;
    case 'rechazar':
      return `Solo se puede rechazar una solicitud pendiente: esta membresía ${ahora[estado]}.`;
    case 'cancelar':
      return `Solo se puede cancelar una membresía aprobada: esta ${ahora[estado]}. Para una solicitud usa «rechazar».`;
    case 'pago':
      return `Solo se puede registrar un pago en una membresía aprobada: esta ${ahora[estado]}.`;
  }
}
