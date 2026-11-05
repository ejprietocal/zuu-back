import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Errores de administración. Códigos y textos iguales a los del mock del front (`mocks/admin.mock.ts`). */
export const ErroresAdmin = {
  usuarioNoEncontrado: () => new ApiError(HttpStatus.NOT_FOUND, 'USUARIO_NO_ENCONTRADO', 'No encontramos ese usuario.'),
  sinCambios: () => new ApiError(HttpStatus.BAD_REQUEST, 'SIN_CAMBIOS', 'No hay cambios para guardar.'),
  rolInvalido: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'ROL_INVALIDO', 'Ese rol no existe.', { rol: 'Rol no válido' }),
  noASiMismoActivo: () => new ApiError(HttpStatus.CONFLICT, 'NO_A_SI_MISMO', 'No puedes desactivar tu propio usuario.'),
  noASiMismoRol: () => new ApiError(HttpStatus.CONFLICT, 'NO_A_SI_MISMO', 'No puedes cambiar tu propio rol.'),
  aliadoRequerido: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'ALIADO_REQUERIDO',
      'Este usuario no tiene tienda. Los vendedores se registran con su tienda y tú la apruebas en Aliados.',
      { rol: 'Sin tienda asociada' },
    ),
  aliadoNoEncontrado: () => new ApiError(HttpStatus.NOT_FOUND, 'ALIADO_NO_ENCONTRADO', 'No encontramos ese aliado.'),
  transicionInvalida: (mensaje: string) => new ApiError(HttpStatus.CONFLICT, 'TRANSICION_INVALIDA', mensaje),
  motivoRequerido: () =>
    new ApiError(
      HttpStatus.BAD_REQUEST,
      'MOTIVO_REQUERIDO',
      'Escribe el motivo de la suspensión (mínimo 5 caracteres).',
      { motivo: 'Obligatorio' },
    ),
  periodoInvalido: (mensaje: string) => new ApiError(HttpStatus.BAD_REQUEST, 'PERIODO_INVALIDO', mensaje),
  diaInvalido: (campo: 'desde' | 'hasta') =>
    new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', 'Revisa los filtros.', {
      [campo]: 'Usa el formato AAAA-MM-DD',
    }),
} as const;
