import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Errores de Experiencias. Códigos y textos de §5 del contrato (docs/contrato-experiencias.md); el front los muestra tal cual. */
export const ErroresExperiencias = {
  /** Id o slug inexistente, o no publicado en las rutas públicas (no se revela que existe). */
  establecimientoNoEncontrado: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'ESTABLECIMIENTO_NO_ENCONTRADO', 'No encontramos ese establecimiento.'),
  experienciaNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'EXPERIENCIA_NO_ENCONTRADA', 'No encontramos esa experiencia.'),
  solicitudNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'SOLICITUD_NO_ENCONTRADA', 'No encontramos esa solicitud.'),
  perfilIncompleto: (detalles: Record<string, string>) =>
    new ApiError(
      HttpStatus.CONFLICT,
      'PERFIL_INCOMPLETO',
      'Al perfil todavía le falta información para publicarse.',
      detalles,
    ),
  propietarioNoValido: (detalles: Record<string, string>) =>
    new ApiError(
      HttpStatus.CONFLICT,
      'PROPIETARIO_NO_VALIDO',
      'Ese usuario no puede ser el dueño del establecimiento.',
      detalles,
    ),
  /** El usuario ya no tiene el rol `anfitrion` en la base (aunque su token todavía lo diga). */
  sinPermiso: () =>
    new ApiError(HttpStatus.FORBIDDEN, 'SIN_PERMISO', 'Esta sección es solo para anfitriones de experiencias.'),
  validacion: (detalles: Record<string, string>) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', 'Revisa los datos enviados.', detalles),
  sinCambios: () => new ApiError(HttpStatus.BAD_REQUEST, 'SIN_CAMBIOS', 'No hay cambios para guardar.'),
} as const;
