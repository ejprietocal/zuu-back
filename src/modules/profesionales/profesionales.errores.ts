import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Errores de profesionales. Códigos y textos de §3.3 del contrato (docs/contrato-profesionales.md); el front los muestra tal cual. */
export const ErroresProfesionales = {
  /** Id inexistente, no UUID o ficha no publicada (en E4); id inexistente o sin rol vigente (en E6). */
  noEncontrado: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'PROFESIONAL_NO_ENCONTRADO', 'No encontramos a ese profesional.'),
  fichaIncompleta: (detalles: Record<string, string>) =>
    new ApiError(
      HttpStatus.CONFLICT,
      'FICHA_INCOMPLETA',
      'La ficha todavía no está completa. Pídele al profesional que termine de llenarla.',
      detalles,
    ),
  contactoPropio: () =>
    new ApiError(HttpStatus.CONFLICT, 'CONTACTO_PROPIO', 'No puedes registrar un contacto en tu propia ficha.'),
  noRecibeConsultas: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'NO_RECIBE_CONSULTAS',
      'Este profesional no está recibiendo consultas por ahora.',
    ),
  /** El usuario ya no tiene el rol `profesional` en la base (aunque su token todavía lo diga). */
  sinPermiso: () =>
    new ApiError(HttpStatus.FORBIDDEN, 'SIN_PERMISO', 'Esta sección es solo para profesionales del agro.'),
  validacion: (detalles: Record<string, string>) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', 'Revisa los datos enviados.', detalles),
} as const;
