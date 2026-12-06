import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';
import { MAX_SLIDES } from './domain/slide.js';

/** Errores del carrusel de la portada (público y administración). El front los muestra tal cual. */
export const ErroresPortada = {
  slideNoEncontrado: () => new ApiError(HttpStatus.NOT_FOUND, 'SLIDE_NO_ENCONTRADO', 'La diapositiva no existe.'),
  imagenNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'IMAGEN_NO_ENCONTRADA', 'Esta diapositiva no tiene foto subida.'),
  portadaLlena: () =>
    new ApiError(HttpStatus.CONFLICT, 'PORTADA_LLENA', `La portada admite hasta ${MAX_SLIDES} diapositivas.`),
  validacion: (detalles: Record<string, string>) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', 'Revisa los datos enviados.', detalles),
  sinCambios: () => new ApiError(HttpStatus.BAD_REQUEST, 'SIN_CAMBIOS', 'No hay cambios para guardar.'),
} as const;
