import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Códigos y mensajes del mock del front (`auth.mock.ts`, `actualizarPerfil`). */
export const ErroresPerfil = {
  nombreInvalido: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'NOMBRE_INVALIDO', 'Escribe tu nombre completo.', {
      nombre: 'Mínimo 3 letras',
    }),
  municipioInvalido: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'MUNICIPIO_INVALIDO', 'Ese municipio no existe.', {
      municipioId: 'No existe',
    }),
} as const;
