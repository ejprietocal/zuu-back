import { ESTADOS_COMISION, type EstadoComision, type EstadoPedido } from '../../../common/types/dominio.js';
import { ROLES, type Rol } from '../../../common/types/rol.js';

/**
 * Agregaciones del panel de administración y de los reportes, como funciones puras sobre filas ya leídas de la base.
 * Espejo de `zuu-front/src/app/mocks/admin-agregaciones.ts`, la definición de referencia:
 *
 *  - «Venta» = pedido **confirmado, entregado o en reclamación** (el pago o el acuerdo ya se confirmó), por el
 *    **subtotal de productos** (sin transporte), que es la base de la comisión.
 *  - Los periodos son meses `YYYY-MM` (hora de Colombia) del mes de **creación** del pedido.
 *  - Por categoría, cada ítem aporta su subtotal a la categoría de su producto y la comisión del pedido se reparte en
 *    proporción a los ítems (el último recibe el redondeo, así la suma de las categorías siempre cuadra con el total).
 */

/** Estados en los que el pedido cuenta como venta. */
export const ESTADOS_VENTA: readonly EstadoPedido[] = ['confirmado', 'entregado', 'en_reclamacion'];
/** Estados «en trámite»: el proveedor todavía no ha confirmado el pago o el acuerdo. */
export const ESTADOS_EN_TRAMITE: readonly EstadoPedido[] = ['creado', 'aceptado'];

/** Orden de los estados del pedido en el panel (igual que `ORDEN_ESTADOS` del front). */
export const ORDEN_ESTADOS_PEDIDO: readonly EstadoPedido[] = [
  'creado',
  'aceptado',
  'confirmado',
  'entregado',
  'rechazado',
  'cancelado',
  'devuelto',
  'en_reclamacion',
];

export const esVenta = (estado: EstadoPedido): boolean => ESTADOS_VENTA.includes(estado);

// ───────────── tipos ─────────────

/** Fila de una agregación de ventas. */
export interface FilaVentas {
  /** Clave estable: `YYYY-MM` (periodo), id del aliado o id de la categoría. */
  clave: string;
  etiqueta: string;
  pedidos: number;
  ventas: number;
  /** Comisión de Zu-Agroo sobre esas ventas. */
  comisiones: number;
  /** Lo que reciben los aliados: ventas − comisiones. */
  netoAliados: number;
}

export interface TotalesVentas {
  pedidos: number;
  ventas: number;
  comisiones: number;
  netoAliados: number;
  ticketPromedio: number;
}

export interface FilaComisionEstado {
  estado: EstadoComision;
  cantidad: number;
  /** Suma de la base (venta) sobre la que se calculó. */
  base: number;
  valor: number;
}

export interface ConteoEstadoPedido {
  estado: EstadoPedido;
  cantidad: number;
  /** Subtotal de productos de esos pedidos. */
  valor: number;
}

export interface ConteoRol {
  rol: Rol;
  total: number;
  activos: number;
}

/** Un pedido que cuenta como venta, con sus ítems por categoría (lo arma el repositorio). */
export interface PedidoVenta {
  id: string;
  /** `YYYY-MM` del mes de creación (hora de Colombia). */
  mes: string;
  aliadoId: string;
  aliadoNombre: string;
  subtotal: number;
  /** Comisión del pedido (la de la tabla de comisiones; 0 si no tiene). */
  comision: number;
  items: { categoriaId: string; categoriaNombre: string; subtotal: number }[];
}

// ───────────── etiquetas ─────────────

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** `2026-09` → `sep 2026`. */
export function etiquetaMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return `${MESES[m - 1] ?? mes} ${a}`;
}

// ───────────── ventas ─────────────

interface Aporte {
  clave: string;
  etiqueta: string;
  pedidoId: string;
  ventas: number;
  comision: number;
}

function agrupar(aportes: readonly Aporte[]): FilaVentas[] {
  const grupos = new Map<string, FilaVentas & { ids: Set<string> }>();
  for (const a of aportes) {
    const fila = grupos.get(a.clave) ?? {
      clave: a.clave,
      etiqueta: a.etiqueta,
      pedidos: 0,
      ventas: 0,
      comisiones: 0,
      netoAliados: 0,
      ids: new Set<string>(),
    };
    fila.ids.add(a.pedidoId);
    fila.ventas += a.ventas;
    fila.comisiones += a.comision;
    grupos.set(a.clave, fila);
  }
  return [...grupos.values()].map(({ ids, ...fila }) => ({
    ...fila,
    pedidos: ids.size,
    netoAliados: fila.ventas - fila.comisiones,
  }));
}

const porVentasDesc = (a: FilaVentas, b: FilaVentas): number =>
  b.ventas - a.ventas || a.etiqueta.localeCompare(b.etiqueta, 'es');

export function ventasPorPeriodo(pedidos: readonly PedidoVenta[]): FilaVentas[] {
  return agrupar(
    pedidos.map((p) => ({
      clave: p.mes,
      etiqueta: etiquetaMes(p.mes),
      pedidoId: p.id,
      ventas: p.subtotal,
      comision: p.comision,
    })),
  ).sort((a, b) => a.clave.localeCompare(b.clave));
}

export function ventasPorAliado(pedidos: readonly PedidoVenta[]): FilaVentas[] {
  return agrupar(
    pedidos.map((p) => ({
      clave: p.aliadoId,
      etiqueta: p.aliadoNombre,
      pedidoId: p.id,
      ventas: p.subtotal,
      comision: p.comision,
    })),
  ).sort(porVentasDesc);
}

/**
 * Reparte la comisión de un pedido entre sus ítems en proporción a su subtotal. Cada parte se redondea a pesos y el
 * último ítem recibe lo que falta, de modo que las partes suman exactamente la comisión.
 */
export function repartirComision(comision: number, subtotales: readonly number[], subtotalPedido: number): number[] {
  const partes: number[] = [];
  let asignada = 0;
  subtotales.forEach((subtotal, i) => {
    const ultimo = i === subtotales.length - 1;
    const parte = ultimo
      ? comision - asignada
      : subtotalPedido > 0
        ? Math.round((comision * subtotal) / subtotalPedido)
        : 0;
    asignada += parte;
    partes.push(parte);
  });
  return partes;
}

export function ventasPorCategoria(pedidos: readonly PedidoVenta[]): FilaVentas[] {
  const aportes: Aporte[] = [];
  for (const p of pedidos) {
    const comisiones = repartirComision(
      p.comision,
      p.items.map((i) => i.subtotal),
      p.subtotal,
    );
    p.items.forEach((it, i) => {
      aportes.push({
        clave: it.categoriaId,
        etiqueta: it.categoriaNombre,
        pedidoId: p.id,
        ventas: it.subtotal,
        comision: comisiones[i],
      });
    });
  }
  return agrupar(aportes).sort(porVentasDesc);
}

export function totalesDeVentas(
  filas: readonly Pick<FilaVentas, 'ventas' | 'comisiones'>[],
  pedidos: number,
): TotalesVentas {
  const ventas = filas.reduce((s, f) => s + f.ventas, 0);
  const comisiones = filas.reduce((s, f) => s + f.comisiones, 0);
  return {
    pedidos,
    ventas,
    comisiones,
    netoAliados: ventas - comisiones,
    ticketPromedio: pedidos > 0 ? Math.round(ventas / pedidos) : 0,
  };
}

// ───────────── comisiones y pedidos por estado ─────────────

/** Siempre devuelve los cinco estados (en cero si no hay comisiones), en el orden del ciclo de vida. */
export function completarComisionesPorEstado(filas: readonly FilaComisionEstado[]): FilaComisionEstado[] {
  return ESTADOS_COMISION.map(
    (estado) => filas.find((f) => f.estado === estado) ?? { estado, cantidad: 0, base: 0, valor: 0 },
  );
}

/** Siempre devuelve los ocho estados del pedido (en cero si no hay), en el orden del panel. */
export function completarPedidosPorEstado(filas: readonly ConteoEstadoPedido[]): ConteoEstadoPedido[] {
  return ORDEN_ESTADOS_PEDIDO.map(
    (estado) => filas.find((f) => f.estado === estado) ?? { estado, cantidad: 0, valor: 0 },
  );
}

/** Siempre devuelve todos los roles (los cinco originales y `anfitrion`), en el orden de `ROLES`. */
export function completarRoles(filas: readonly ConteoRol[]): ConteoRol[] {
  return ROLES.map((rol) => filas.find((f) => f.rol === rol) ?? { rol, total: 0, activos: 0 });
}

/** Suma de valor y cantidad de los estados indicados. */
export function sumarEstadosComision(
  filas: readonly FilaComisionEstado[],
  estados: readonly EstadoComision[],
): { cantidad: number; valor: number } {
  const elegidas = filas.filter((f) => estados.includes(f.estado));
  return { cantidad: elegidas.reduce((s, f) => s + f.cantidad, 0), valor: elegidas.reduce((s, f) => s + f.valor, 0) };
}

export interface ResumenComisionesReporte {
  /** Todo lo generado (sin anuladas). */
  totalGenerado: number;
  /** Confirmadas y ajustadas que aún no se pagan. */
  porPagar: number;
  pagado: number;
}

export function resumirComisiones(porEstado: readonly FilaComisionEstado[]): ResumenComisionesReporte {
  const valor = (e: EstadoComision): number => porEstado.find((f) => f.estado === e)?.valor ?? 0;
  return {
    totalGenerado: porEstado.filter((f) => f.estado !== 'anulada').reduce((s, f) => s + f.valor, 0),
    porPagar: valor('confirmada') + valor('ajustada'),
    pagado: valor('pagada'),
  };
}
