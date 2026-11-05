import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Mismo código y mensaje que el mock del front (`cotizaciones.mock.ts`). */
export const ErroresCotizacion = {
  noEncontrada: () => new ApiError(HttpStatus.NOT_FOUND, 'COTIZACION_NO_ENCONTRADA', 'No encontramos esa cotización.'),
} as const;
