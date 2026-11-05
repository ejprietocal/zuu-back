import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../../common/exceptions/api-error.js';

/**
 * Errores propios de la creación de pedidos y cotizaciones. Los códigos y mensajes son los del mock del front
 * (`zuu-front/src/app/mocks/pedidos.mock.ts`), así las pantallas no cambian al conectar la API real.
 * (`SIN_STOCK` y `SIN_COBERTURA` ya viven en el catálogo compartido `Errores`.)
 */
export const ErroresPedido = {
  tiendaNoDisponible: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'ALIADO_NO_ENCONTRADO', 'La tienda ya no está disponible.'),
  pedidoVacio: () => new ApiError(HttpStatus.BAD_REQUEST, 'PEDIDO_VACIO', 'Agrega al menos un producto.'),
  direccionRequerida: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'DIRECCION_REQUERIDA', 'Indica la finca o dirección de entrega.', {
      direccionEntrega: 'Obligatorio',
    }),
  productoNoDisponible: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'PRODUCTO_NO_ENCONTRADO', 'Un producto del pedido ya no está disponible.'),
  cantidadInvalida: (producto: string) =>
    new ApiError(HttpStatus.BAD_REQUEST, 'CANTIDAD_INVALIDA', `Revisa la cantidad de ${producto}.`),
} as const;
