import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Errores de las categorías del marketplace (públicos y de administración). Mismos códigos y textos que el mock del front. */
export const ErroresCatalogo = {
  categoriaNoEncontrada: () => new ApiError(HttpStatus.NOT_FOUND, 'CATEGORIA_NO_ENCONTRADA', 'La categoría no existe.'),
  imagenNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'IMAGEN_NO_ENCONTRADA', 'Esta categoría no tiene foto subida.'),
} as const;
