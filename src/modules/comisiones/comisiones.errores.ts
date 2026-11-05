import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Errores de la configuración de comisiones y las liquidaciones. Códigos y textos iguales a los del mock del front. */
export const ErroresComisiones = {
  porcentajeInvalido: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'PORCENTAJE_INVALIDO', 'El porcentaje debe estar entre 0 y 100.', {
      porcentaje: 'Entre 0 y 100',
    }),
  objetivoRequerido: (campo: string, mensaje: string) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'OBJETIVO_REQUERIDO', mensaje, { [campo]: 'Obligatorio' }),
  reglaNoEncontrada: () => new ApiError(HttpStatus.NOT_FOUND, 'REGLA_NO_ENCONTRADA', 'No encontramos esa regla.'),
  reglaDuplicada: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'REGLA_DUPLICADA',
      'Ya hay una regla activa para ese alcance y objetivo. Edítala o desactívala primero.',
    ),
  globalRequerida: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'GLOBAL_REQUERIDA',
      'Debe haber siempre una regla global activa: es la que se aplica cuando no hay una más específica.',
    ),
  liquidacionNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'LIQUIDACION_NO_ENCONTRADA', 'No encontramos esa liquidación.'),
  yaPagada: () => new ApiError(HttpStatus.CONFLICT, 'YA_PAGADA', 'Esta liquidación ya está pagada.'),
} as const;
