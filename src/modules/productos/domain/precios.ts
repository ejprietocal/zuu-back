/** Reglas de precio e inventario. Funciones puras (sin base de datos): espejo de `zuu-front/src/app/core/utils/precios.ts`. */

export interface TramoVolumen {
  cantidadMinima: number;
  precio: number;
}

export interface PrecioDeUnidad {
  precio: number;
  preciosVolumen: readonly TramoVolumen[];
}

/** Precio unitario aplicable: el del tramo más alto cuya cantidad mínima se alcanza; si ninguno, el precio base. */
export function precioPorVolumen(unidad: PrecioDeUnidad, cantidad: number): number {
  const tramo = unidad.preciosVolumen
    .filter((p) => cantidad >= p.cantidadMinima)
    .sort((a, b) => b.cantidadMinima - a.cantidadMinima)[0];
  return tramo ? tramo.precio : unidad.precio;
}

export type EstadoStock = 'agotado' | 'bajo' | 'disponible';

export function estadoStock(inventario: { cantidad: number; umbralBajo: number }): EstadoStock {
  if (inventario.cantidad <= 0) return 'agotado';
  return inventario.cantidad <= inventario.umbralBajo ? 'bajo' : 'disponible';
}
