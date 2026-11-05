import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Códigos y mensajes del mock del front (`favoritos.mock.ts`). */
export const ErroresFavoritos = {
  nombreRequerido: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'NOMBRE_REQUERIDO', 'Ponle un nombre a la lista.', { nombre: 'Obligatorio' }),
  listaNoEncontrada: () => new ApiError(HttpStatus.NOT_FOUND, 'LISTA_NO_ENCONTRADA', 'No encontramos esa lista.'),
} as const;
