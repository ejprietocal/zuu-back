import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/**
 * Errores de Membresías. Códigos y textos de §3 del contrato (docs/contrato-membresias.md); el front los muestra tal cual.
 * `LIMITE_MEMBRESIA` y `ALIADO_SIN_MEMBRESIA` están en `common/membresias/limites.ts` (los usan también otros módulos).
 */
export const ErroresMembresias = {
  planNoEncontrado: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'PLAN_NO_ENCONTRADO', 'No encontramos ese plan de membresía.'),
  /** El plan está inactivo o no incluye el rol del usuario. */
  planNoDisponible: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'PLAN_NO_DISPONIBLE',
      'Ese plan no está disponible para tu cuenta en este momento. Elige otro nivel.',
    ),
  planNoIncluyeRol: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'PLAN_NO_DISPONIBLE',
      'Ese plan no incluye el rol de este usuario. Elige un plan que lo incluya.',
    ),
  precioFueraDeRango: (mensaje: string) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'PRECIO_FUERA_DE_RANGO', mensaje, { precioMensual: mensaje }),
  solicitudExistente: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'SOLICITUD_EXISTENTE',
      'Ya tienes una solicitud de membresía en revisión. Retírala si quieres pedir otro nivel.',
    ),
  membresiaVigente: () =>
    new ApiError(HttpStatus.CONFLICT, 'MEMBRESIA_VIGENTE', 'Ya tienes una membresía vigente con ese plan.'),
  membresiaNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'MEMBRESIA_NO_ENCONTRADA', 'No encontramos esa membresía.'),
  sinSolicitud: () => new ApiError(HttpStatus.NOT_FOUND, 'SIN_SOLICITUD', 'No tienes una solicitud de membresía abierta.'),
  estadoInvalido: (mensaje: string) => new ApiError(HttpStatus.CONFLICT, 'ESTADO_INVALIDO', mensaje),
  usuarioNoEncontrado: () => new ApiError(HttpStatus.NOT_FOUND, 'USUARIO_NO_ENCONTRADO', 'No encontramos ese usuario.'),
  usuarioSinRolElegible: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'USUARIO_SIN_ROL_ELEGIBLE',
      'Solo los vendedores, anfitriones, profesionales y transportadores tienen membresía.',
    ),
  /** El usuario ya no tiene uno de los 4 roles con oferta en la base (aunque su token todavía lo diga). */
  sinPermiso: () =>
    new ApiError(
      HttpStatus.FORBIDDEN,
      'SIN_PERMISO',
      'Esta sección es solo para quienes ofrecen productos, servicios o experiencias en Zu-Agroo.',
    ),
  validacion: (detalles: Record<string, string>) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', 'Revisa los datos enviados.', detalles),
  periodoInvalido: (mensaje: string) => new ApiError(HttpStatus.BAD_REQUEST, 'PERIODO_INVALIDO', mensaje),
} as const;
