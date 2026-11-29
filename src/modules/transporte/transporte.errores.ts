import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Errores de Transporte. Códigos y textos del §6 del contrato (docs/contrato-transporte.md); el front los muestra tal cual. */
export const ErroresTransporte = {
  /** Slug o id inexistente, o no visible en las rutas públicas (no se revela que existe). */
  transportadorNoEncontrado: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'TRANSPORTADOR_NO_ENCONTRADO', 'No encontramos ese transportador.'),
  solicitudNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'SOLICITUD_NO_ENCONTRADA', 'No encontramos esa solicitud.'),
  perfilIncompleto: (detalles: Record<string, string>) =>
    new ApiError(
      HttpStatus.CONFLICT,
      'PERFIL_INCOMPLETO',
      'Al perfil todavía le falta información para verificarlo.',
      detalles,
    ),
  /** El usuario ya no tiene el rol `transportador` en la base (aunque su token todavía lo diga). */
  sinPermiso: () => new ApiError(HttpStatus.FORBIDDEN, 'SIN_PERMISO', 'Esta sección es solo para transportadores.'),
  validacion: (detalles: Record<string, string>) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', 'Revisa los datos enviados.', detalles),
  sinCambios: () => new ApiError(HttpStatus.BAD_REQUEST, 'SIN_CAMBIOS', 'No hay cambios para guardar.'),
} as const;
