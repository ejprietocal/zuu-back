import { diasDelRango, enRango, type RangoPeriodo } from './periodos.js';

/**
 * Definición de «venta» en el panel del vendedor (igual que `zuu-front/.../vendedor/utils/ventas.ts`):
 *
 *  - Una venta es un pedido **entregado**: es cuando la comisión pasa a «confirmada» y el dinero es del aliado.
 *    Los pedidos confirmados (pago o acuerdo listo) se muestran aparte como «por entregar».
 *  - El valor es el **subtotal de productos** (sin transporte), el mismo sobre el que se calcula la comisión.
 *  - El día de la venta es el de la entrega (el último evento «entregado» del pedido), en hora de Colombia.
 *  - Un pedido devuelto, cancelado o en reclamación no cuenta.
 */

/** Ventas de un día (ya agregadas por la base de datos: pedidos entregados ese día). */
export interface VentaDia {
  /** `YYYY-MM-DD` en hora de Colombia. */
  fecha: string;
  ventas: number;
  pedidos: number;
}

export interface PuntoVentaDia {
  fecha: string;
  ventas: number;
  pedidos: number;
}

export interface TotalVentas {
  total: number;
  pedidos: number;
}

/** Suma las ventas cuyo día de entrega cae dentro del rango. */
export function totalEnRango(dias: readonly VentaDia[], rango: Pick<RangoPeriodo, 'desde' | 'hasta'>): TotalVentas {
  let total = 0;
  let pedidos = 0;
  for (const d of dias) {
    if (enRango(d.fecha, rango)) {
      total += d.ventas;
      pedidos += d.pedidos;
    }
  }
  return { total, pedidos };
}

/** Un punto por cada día del rango (con ceros), con las ventas reales de cada día. */
export function serieDiaria(dias: readonly VentaDia[], rango: Pick<RangoPeriodo, 'desde' | 'hasta'>): PuntoVentaDia[] {
  const porDia = new Map<string, PuntoVentaDia>(
    diasDelRango(rango).map((fecha) => [fecha, { fecha, ventas: 0, pedidos: 0 }]),
  );
  for (const d of dias) {
    const punto = porDia.get(d.fecha);
    if (punto) {
      punto.ventas += d.ventas;
      punto.pedidos += d.pedidos;
    }
  }
  return [...porDia.values()];
}

/**
 * Visitas del periodo. La tienda solo guarda el total acumulado (no hay bitácora de visitas), así que el periodo se
 * estima con el promedio diario de su vida (mínimo 30 días, para no inflar tiendas nuevas) por los días del periodo.
 * Es determinista: sin ruido aleatorio.
 */
export function visitasEstimadas(total: number, creadaEn: Date | string, ahora: Date, diasPeriodo: number): number {
  const msVida = ahora.getTime() - (typeof creadaEn === 'string' ? Date.parse(creadaEn) : creadaEn.getTime());
  const diasVida = Math.max(30, Math.round(msVida / 86_400_000));
  return Math.round((total * diasPeriodo) / diasVida);
}
