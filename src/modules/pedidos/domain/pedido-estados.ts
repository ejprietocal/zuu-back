import type { EstadoPedido } from '../../../common/types/dominio.js';
import type { Rol } from '../../../common/types/rol.js';

/**
 * Máquina de estados del pedido. Espejo de `zuu-front/src/app/core/utils/pedido-estados.ts`: las pantallas muestran los
 * botones que el front calcula y este módulo es quien realmente permite o rechaza el cambio.
 *
 *   creado → aceptado | rechazado | cancelado
 *   aceptado → confirmado | cancelado
 *   confirmado → entregado | cancelado
 *   entregado → en_reclamacion | devuelto
 *   en_reclamacion → entregado (resuelta) | devuelto
 */
export interface Transicion {
  a: EstadoPedido;
  roles: Rol[];
  etiqueta: string;
  /** Exige un motivo en `nota`. */
  requiereNota?: boolean;
}

export const ETIQUETA_ESTADO: Record<EstadoPedido, string> = {
  creado: 'Creado',
  aceptado: 'Aceptado',
  rechazado: 'Rechazado',
  confirmado: 'Confirmado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  devuelto: 'Devuelto',
  en_reclamacion: 'En reclamación',
};

export const TRANSICIONES: Record<EstadoPedido, Transicion[]> = {
  creado: [
    { a: 'aceptado', roles: ['vendedor', 'admin'], etiqueta: 'Aceptar pedido' },
    { a: 'rechazado', roles: ['vendedor', 'admin'], etiqueta: 'Rechazar', requiereNota: true },
    { a: 'cancelado', roles: ['comprador'], etiqueta: 'Cancelar pedido', requiereNota: true },
  ],
  aceptado: [
    { a: 'confirmado', roles: ['vendedor', 'admin'], etiqueta: 'Confirmar pago o acuerdo' },
    { a: 'cancelado', roles: ['comprador', 'vendedor', 'admin'], etiqueta: 'Cancelar pedido', requiereNota: true },
  ],
  confirmado: [
    { a: 'entregado', roles: ['vendedor', 'admin'], etiqueta: 'Registrar entrega' },
    { a: 'cancelado', roles: ['vendedor', 'admin'], etiqueta: 'Cancelar pedido', requiereNota: true },
  ],
  entregado: [
    { a: 'en_reclamacion', roles: ['comprador', 'admin'], etiqueta: 'Abrir reclamación', requiereNota: true },
    { a: 'devuelto', roles: ['vendedor', 'admin'], etiqueta: 'Registrar devolución', requiereNota: true },
  ],
  en_reclamacion: [
    { a: 'entregado', roles: ['vendedor', 'admin'], etiqueta: 'Resolver reclamación', requiereNota: true },
    { a: 'devuelto', roles: ['vendedor', 'admin'], etiqueta: 'Aceptar devolución', requiereNota: true },
  ],
  rechazado: [],
  cancelado: [],
  devuelto: [],
};

/** La transición `de → a` si `rol` puede hacerla; `undefined` si no existe o no le corresponde. */
export function buscarTransicion(de: EstadoPedido, a: EstadoPedido, rol: Rol): Transicion | undefined {
  return TRANSICIONES[de].find((t) => t.a === a && t.roles.includes(rol));
}

/** Acciones disponibles hoy para el rol sobre un pedido en ese estado. */
export const accionesPara = (estado: EstadoPedido, rol: Rol): Transicion[] =>
  TRANSICIONES[estado].filter((t) => t.roles.includes(rol));

export const esEstadoFinal = (estado: EstadoPedido): boolean => TRANSICIONES[estado].length === 0;

// ───────────── Rol y alcance del usuario sobre un pedido ─────────────

export interface QuienActua {
  id: string;
  roles: readonly Rol[];
  aliadoId?: string;
}

export interface DuenosDelPedido {
  compradorId: string;
  aliadoId: string;
}

/** ¿Puede ver el pedido? Admin todos; vendedor los de su tienda; comprador los suyos. */
export function puedeVerPedido(usuario: QuienActua, pedido: DuenosDelPedido): boolean {
  if (usuario.roles.includes('admin')) return true;
  if (usuario.roles.includes('vendedor')) return !!usuario.aliadoId && pedido.aliadoId === usuario.aliadoId;
  if (usuario.roles.includes('comprador')) return pedido.compradorId === usuario.id;
  return false;
}

/** Rol con el que el usuario actúa sobre este pedido (define qué transiciones puede ejecutar). */
export function rolEnPedido(usuario: QuienActua, pedido: DuenosDelPedido): Rol {
  if (usuario.roles.includes('admin')) return 'admin';
  if (usuario.roles.includes('vendedor') && usuario.aliadoId === pedido.aliadoId) return 'vendedor';
  return 'comprador';
}

// ───────────── Efectos colaterales de cada cambio de estado ─────────────

/**
 * Inventario: se descuenta al confirmar y se repone si el pedido se cancela o devuelve después de haber descontado.
 * +1 = reponer, -1 = descontar, 0 = sin efecto.
 */
export function efectoInventario(anterior: EstadoPedido, nuevo: EstadoPedido): -1 | 0 | 1 {
  if (nuevo === 'confirmado') return -1;
  if (['cancelado', 'devuelto'].includes(nuevo) && ['confirmado', 'entregado', 'en_reclamacion'].includes(anterior))
    return 1;
  return 0;
}

export type EfectoComision =
  /** Pedido entregado: la comisión se confirma y entra a la liquidación abierta del periodo. */
  | { accion: 'confirmar' }
  /** Pedido que no se completó: la comisión se anula (valor y neto en 0). */
  | { accion: 'anular' }
  /** Reclamación abierta: la comisión vuelve a pendiente y sale de la liquidación. */
  | { accion: 'suspender' };

export function efectoComision(nuevo: EstadoPedido): EfectoComision | null {
  switch (nuevo) {
    case 'entregado':
      return { accion: 'confirmar' };
    case 'cancelado':
    case 'rechazado':
    case 'devuelto':
      return { accion: 'anular' };
    case 'en_reclamacion':
      return { accion: 'suspender' };
    default:
      return null;
  }
}
