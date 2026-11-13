import type { EstadoPedido } from '../../../common/types/dominio.js';
import { ROLES, type Rol } from '../../../common/types/rol.js';

/**
 * Agregaciones del panel de administración y de los reportes, como funciones puras sobre filas ya leídas de la base.
 * Espejo de `zuu-front/src/app/mocks/admin-agregaciones.ts`, la definición de referencia:
 *
 *  - «Venta» = pedido **confirmado, entregado o en reclamación** (el pago o el acuerdo ya se confirmó), por el
 *    **subtotal de productos** (sin transporte).
 *  - Los periodos son meses `YYYY-MM` (hora de Colombia) del mes de **creación** del pedido.
 *  - Por categoría, cada ítem aporta su subtotal a la categoría de su producto (la suma de las categorías cuadra con el total).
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
}

export interface TotalesVentas {
  pedidos: number;
  ventas: number;
  ticketPromedio: number;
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
}

function agrupar(aportes: readonly Aporte[]): FilaVentas[] {
  const grupos = new Map<string, FilaVentas & { ids: Set<string> }>();
  for (const a of aportes) {
    const fila = grupos.get(a.clave) ?? {
      clave: a.clave,
      etiqueta: a.etiqueta,
      pedidos: 0,
      ventas: 0,
      ids: new Set<string>(),
    };
    fila.ids.add(a.pedidoId);
    fila.ventas += a.ventas;
    grupos.set(a.clave, fila);
  }
  return [...grupos.values()].map(({ ids, ...fila }) => ({ ...fila, pedidos: ids.size }));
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
    })),
  ).sort(porVentasDesc);
}

export function ventasPorCategoria(pedidos: readonly PedidoVenta[]): FilaVentas[] {
  const aportes: Aporte[] = [];
  for (const p of pedidos) {
    for (const it of p.items) {
      aportes.push({ clave: it.categoriaId, etiqueta: it.categoriaNombre, pedidoId: p.id, ventas: it.subtotal });
    }
  }
  return agrupar(aportes).sort(porVentasDesc);
}

export function totalesDeVentas(filas: readonly Pick<FilaVentas, 'ventas'>[], pedidos: number): TotalesVentas {
  const ventas = filas.reduce((s, f) => s + f.ventas, 0);
  return { pedidos, ventas, ticketPromedio: pedidos > 0 ? Math.round(ventas / pedidos) : 0 };
}

// ───────────── pedidos por estado y roles ─────────────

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
