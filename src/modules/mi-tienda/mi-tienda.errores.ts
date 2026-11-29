import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/** Errores del panel del vendedor. Códigos y textos iguales a los del mock del front (`mocks/mi-tienda.mock.ts`). */
export const ErroresTienda = {
  /** Usuario con rol vendedor pero sin tienda vinculada. */
  sinTienda: () => new ApiError(HttpStatus.FORBIDDEN, 'SIN_PERMISO', 'Esta sección es solo para aliados vendedores.'),
  tiendaNoEncontrada: () => new ApiError(HttpStatus.NOT_FOUND, 'ALIADO_NO_ENCONTRADO', 'No encontramos tu tienda.'),
  productoNoEncontrado: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'PRODUCTO_NO_ENCONTRADO', 'No encontramos ese producto en tu tienda.'),
  unidadNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'UNIDAD_NO_ENCONTRADA', 'No encontramos esa unidad en tu tienda.'),
  categoriaNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'CATEGORIA_NO_ENCONTRADA', 'La categoría elegida no existe.'),
  categoriasNoEncontradas: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'CATEGORIA_NO_ENCONTRADA', 'Una de las categorías no existe.'),
  municipioNoEncontrado: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'MUNICIPIO_NO_ENCONTRADO', 'Uno de los municipios de cobertura no existe.'),
  validacion: (mensaje: string, detalles: Record<string, string>) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', mensaje, detalles),
  productoConPedidos: (mensaje: string) => new ApiError(HttpStatus.CONFLICT, 'PRODUCTO_CON_PEDIDOS', mensaje),
  unidadConPedidos: (mensaje: string) => new ApiError(HttpStatus.CONFLICT, 'UNIDAD_CON_PEDIDOS', mensaje),

  // ───── catálogo propio (secciones e importación; docs/contrato-catalogo.md) ─────
  seccionNoEncontrada: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'SECCION_NO_ENCONTRADA', 'No encontramos esa sección en tu tienda.'),
  seccionDuplicada: () =>
    new ApiError(HttpStatus.CONFLICT, 'SECCION_DUPLICADA', 'Ya tienes una sección con ese nombre.', {
      nombre: 'Ya existe en tu tienda',
    }),
  limiteSecciones: (maximo: number) =>
    new ApiError(
      HttpStatus.CONFLICT,
      'LIMITE_SECCIONES',
      `Puedes tener hasta ${maximo} secciones. Une o elimina alguna para crear otra.`,
    ),
  /** El lote importado no cabe en el límite de publicaciones del plan (mismo código que los demás límites). */
  limiteImportacion: (mensaje: string, detalles: Record<string, string>) =>
    new ApiError(HttpStatus.CONFLICT, 'LIMITE_MEMBRESIA', mensaje, detalles),
} as const;
