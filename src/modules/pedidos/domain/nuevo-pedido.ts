import { Errores } from '../../../common/exceptions/api-error.js';
import { precioPorVolumen, type PrecioDeUnidad } from '../../productos/domain/precios.js';
import { ErroresPedido } from '../pedidos.errores.js';

/**
 * Reglas puras de la creación de un pedido (sin base de datos). Espejo de `crearInterno` en
 * `zuu-front/src/app/mocks/pedidos.mock.ts`: mismas validaciones, mismos códigos de error.
 */

/** Renglón que pide el comprador. */
export interface ItemSolicitado {
  productoId: string;
  unidadId: string;
  cantidad: number;
}

/** Unidad de comercialización vigente en el catálogo, con las existencias de hoy. */
export interface UnidadDisponible extends PrecioDeUnidad {
  unidadId: string;
  productoId: string;
  categoriaId: string;
  nombreProducto: string;
  nombreUnidad: string;
  stock: number;
}

/** Renglón ya valorado: precio unitario con descuento por volumen y subtotal. */
export interface LineaPedido {
  productoId: string;
  unidadId: string;
  categoriaId: string;
  nombreProducto: string;
  nombreUnidad: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface TotalesPedido {
  subtotal: number;
  costoTransporte: number;
  total: number;
}

/** Días que dura vigente una cotización. */
export const VIGENCIA_COTIZACION_DIAS = 7;

/**
 * Junta los renglones repetidos de la misma unidad (suma las cantidades, conserva el orden de aparición). Así el
 * stock y el precio por volumen se calculan sobre la cantidad total pedida de cada unidad.
 */
export function consolidarItems(items: readonly ItemSolicitado[]): ItemSolicitado[] {
  const porUnidad = new Map<string, ItemSolicitado>();
  for (const item of items) {
    const clave = `${item.productoId}:${item.unidadId}`;
    const previo = porUnidad.get(clave);
    if (previo) previo.cantidad += item.cantidad;
    else porUnidad.set(clave, { ...item });
  }
  return [...porUnidad.values()];
}

/**
 * Valora cada renglón contra el catálogo. Lanza el error de negocio del primer renglón inválido:
 * `PRODUCTO_NO_ENCONTRADO` (no existe, es de otra tienda o está inactivo), `CANTIDAD_INVALIDA` o `SIN_STOCK`.
 */
export function armarLineas(
  items: readonly ItemSolicitado[],
  catalogo: ReadonlyMap<string, UnidadDisponible>,
): LineaPedido[] {
  return consolidarItems(items).map((item): LineaPedido => {
    const unidad = catalogo.get(item.unidadId);
    if (!unidad || unidad.productoId !== item.productoId) throw ErroresPedido.productoNoDisponible();
    if (!Number.isInteger(item.cantidad) || item.cantidad <= 0)
      throw ErroresPedido.cantidadInvalida(unidad.nombreProducto);
    if (unidad.stock < item.cantidad) {
      throw Errores.sinStock(
        `Solo quedan ${unidad.stock} ${unidad.nombreUnidad.toLowerCase()} de ${unidad.nombreProducto}.`,
      );
    }
    const precioUnitario = precioPorVolumen(unidad, item.cantidad);
    return {
      productoId: unidad.productoId,
      unidadId: unidad.unidadId,
      categoriaId: unidad.categoriaId,
      nombreProducto: unidad.nombreProducto,
      nombreUnidad: unidad.nombreUnidad,
      cantidad: item.cantidad,
      precioUnitario,
      subtotal: precioUnitario * item.cantidad,
    };
  });
}

/** Subtotal de productos + transporte de la tienda hasta el municipio. `total = subtotal + transporte`. */
export function totalesPedido(
  lineas: readonly Pick<LineaPedido, 'subtotal'>[],
  costoTransporte: number,
): TotalesPedido {
  const subtotal = lineas.reduce((suma, l) => suma + l.subtotal, 0);
  return { subtotal, costoTransporte, total: subtotal + costoTransporte };
}

/** `ZA-2026-0007` / `CT-2026-0007`: prefijo, año y consecutivo de al menos 4 dígitos. */
export function formatearCodigo(prefijo: 'ZA' | 'CT', anio: number | string, consecutivo: number): string {
  return `${prefijo}-${anio}-${String(consecutivo).padStart(4, '0')}`;
}
