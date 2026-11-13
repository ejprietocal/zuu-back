import { emailValido, esEnteroEnRango, limpiar, limpiarOpcional, telefonoValido } from './campos.js';
import { esFechaDia } from './fechas.js';

/*
 * Reglas de la solicitud de un visitante SIN cuenta (X3). Puras, con prueba unitaria. Contrato: §3.5.
 */

export const NOMBRE_MIN = 2;
export const NOMBRE_MAX = 80;
export const EMAIL_MAX = 120;
export const PERSONAS_MAX = 500;
export const MENSAJE_MAX = 1000;
export const NOTA_MAX = 500;

/** Cuerpo de `POST …/solicitudes` ya parseado (`NuevaSolicitudDto` lo cumple estructuralmente). */
export interface SolicitudEntrada {
  nombre: string;
  telefono: string;
  email: string | null;
  fechaTentativa: string | null;
  numPersonas: number;
  mensaje: string;
  experienciaId: string | null;
  aceptaDatos: boolean;
}

export function normalizarSolicitud(s: SolicitudEntrada): SolicitudEntrada {
  return {
    nombre: limpiar(s.nombre),
    telefono: limpiar(s.telefono),
    email: limpiarOpcional(s.email),
    fechaTentativa: limpiarOpcional(s.fechaTentativa),
    numPersonas: s.numPersonas,
    mensaje: limpiar(s.mensaje),
    experienciaId: limpiarOpcional(s.experienciaId)?.toLowerCase() ?? null,
    aceptaDatos: s.aceptaDatos === true,
  };
}

/** Errores por campo de una solicitud ya normalizada (vacío = válida). `hoy` es `AAAA-MM-DD` en hora de Colombia. */
export function validarSolicitud(s: SolicitudEntrada, hoy: string): Record<string, string> {
  const errores: Record<string, string> = {};
  if (s.nombre.length < NOMBRE_MIN || s.nombre.length > NOMBRE_MAX)
    errores['nombre'] = `Escribe tu nombre (de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres)`;
  if (!telefonoValido(s.telefono)) errores['telefono'] = 'Escribe un teléfono válido, por ejemplo 300 123 4567';
  if (s.email !== null && (s.email.length > EMAIL_MAX || !emailValido(s.email)))
    errores['email'] = 'Escribe un correo válido';
  if (s.fechaTentativa !== null) {
    if (!esFechaDia(s.fechaTentativa)) errores['fechaTentativa'] = 'Usa el formato AAAA-MM-DD';
    else if (s.fechaTentativa < hoy) errores['fechaTentativa'] = 'La fecha no puede ser anterior a hoy';
  }
  if (!esEnteroEnRango(s.numPersonas, 1, PERSONAS_MAX))
    errores['numPersonas'] = `Indica entre 1 y ${PERSONAS_MAX} personas`;
  if (s.mensaje.length > MENSAJE_MAX) errores['mensaje'] = `Máximo ${MENSAJE_MAX} caracteres`;
  if (!s.aceptaDatos) errores['aceptaDatos'] = 'Debes autorizar el tratamiento de tus datos para enviar la solicitud';
  return errores;
}
