import { precioPorVolumen } from './precios.js';
import type { OfertaComparadaDto } from '../dto/producto.dto.js';
import type { ProductoConAliadoDto, ProductoUnidadDto } from '../dto/producto.dto.js';

export interface CandidatoOferta {
  producto: ProductoConAliadoDto;
  unidad: ProductoUnidadDto;
  /** `null` si el proveedor no entrega en el municipio. */
  cobertura: { costoEnvio: number; diasEntrega: number } | null;
}

/** 0 = llega y hay existencias; 1 = llega pero no alcanza el stock; 2 = no llega. */
const rango = (o: Pick<OfertaComparadaDto, 'cubreMunicipio' | 'disponible'>): number =>
  o.cubreMunicipio ? (o.disponible ? 0 : 1) : 2;

/**
 * Comparador de proveedores por costo total (precio con descuento por volumen + transporte hasta la finca).
 * Orden: primero las que llegan y tienen stock, de menor a mayor costo total; luego las que llegan sin stock
 * suficiente; al final las que no llegan. La primera de las aptas es «la mejor» y cada apta muestra su ahorro
 * frente a la más cara.
 */
export function armarComparacion(candidatos: readonly CandidatoOferta[], cantidad: number): OfertaComparadaDto[] {
  const ofertas: OfertaComparadaDto[] = candidatos.map(({ producto, unidad, cobertura }) => {
    const precioUnitario = precioPorVolumen(unidad, cantidad);
    const subtotal = precioUnitario * cantidad;
    return {
      producto,
      unidad,
      cantidad,
      precioUnitario,
      subtotal,
      costoTransporte: cobertura ? cobertura.costoEnvio : null,
      diasEntrega: cobertura ? cobertura.diasEntrega : null,
      cubreMunicipio: !!cobertura,
      costoTotal: cobertura ? subtotal + cobertura.costoEnvio : null,
      disponible: unidad.inventario.cantidad >= cantidad,
      stock: unidad.inventario.cantidad,
      inventarioActualizadoEn: unidad.inventario.actualizadoEn,
      esMejor: false,
      ahorro: 0,
    };
  });

  ofertas.sort((a, b) => rango(a) - rango(b) || (a.costoTotal ?? 0) - (b.costoTotal ?? 0) || a.subtotal - b.subtotal);

  const aptas = ofertas.filter((o) => rango(o) === 0);
  if (aptas.length) {
    aptas[0].esMejor = true;
    const maxima = Math.max(...aptas.map((o) => o.costoTotal ?? 0));
    for (const o of aptas) o.ahorro = maxima - (o.costoTotal ?? 0);
  }
  return ofertas;
}
