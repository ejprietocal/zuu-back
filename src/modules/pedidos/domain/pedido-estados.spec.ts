import { ESTADOS_PEDIDO, type EstadoPedido } from '../../../common/types/dominio.js';
import type { Rol } from '../../../common/types/rol.js';
import {
  accionesPara,
  buscarTransicion,
  efectoComision,
  efectoInventario,
  esEstadoFinal,
  puedeVerPedido,
  rolEnPedido,
  TRANSICIONES,
} from './pedido-estados.js';

describe('máquina de estados del pedido', () => {
  it('define transiciones para los 8 estados', () => {
    expect(Object.keys(TRANSICIONES).sort()).toEqual([...ESTADOS_PEDIDO].sort());
  });

  it('solo permite el camino feliz creado → aceptado → confirmado → entregado al vendedor', () => {
    expect(buscarTransicion('creado', 'aceptado', 'vendedor')).toBeDefined();
    expect(buscarTransicion('aceptado', 'confirmado', 'vendedor')).toBeDefined();
    expect(buscarTransicion('confirmado', 'entregado', 'vendedor')).toBeDefined();
  });

  it('rechaza saltos de estado', () => {
    expect(buscarTransicion('creado', 'entregado', 'admin')).toBeUndefined();
    expect(buscarTransicion('creado', 'confirmado', 'admin')).toBeUndefined();
    expect(buscarTransicion('aceptado', 'entregado', 'vendedor')).toBeUndefined();
  });

  it('respeta qué rol puede ejecutar cada transición', () => {
    expect(buscarTransicion('creado', 'aceptado', 'comprador')).toBeUndefined();
    expect(buscarTransicion('creado', 'cancelado', 'comprador')).toBeDefined();
    expect(buscarTransicion('creado', 'cancelado', 'vendedor')).toBeUndefined();
    expect(buscarTransicion('entregado', 'en_reclamacion', 'comprador')).toBeDefined();
    expect(buscarTransicion('entregado', 'en_reclamacion', 'vendedor')).toBeUndefined();
    expect(buscarTransicion('entregado', 'devuelto', 'vendedor')).toBeDefined();
    expect(buscarTransicion('creado', 'aceptado', 'transportador')).toBeUndefined();
  });

  it('exige nota al rechazar, cancelar, reclamar, devolver y resolver, pero no al aceptar, confirmar ni entregar', () => {
    for (const [de, a] of [
      ['creado', 'rechazado'],
      ['creado', 'cancelado'],
      ['aceptado', 'cancelado'],
      ['confirmado', 'cancelado'],
      ['entregado', 'en_reclamacion'],
      ['entregado', 'devuelto'],
      ['en_reclamacion', 'entregado'],
      ['en_reclamacion', 'devuelto'],
    ] as [EstadoPedido, EstadoPedido][]) {
      expect(TRANSICIONES[de].find((t) => t.a === a)?.requiereNota, `${de} → ${a}`).toBe(true);
    }
    for (const [de, a] of [
      ['creado', 'aceptado'],
      ['aceptado', 'confirmado'],
      ['confirmado', 'entregado'],
    ] as [EstadoPedido, EstadoPedido][]) {
      expect(TRANSICIONES[de].find((t) => t.a === a)?.requiereNota).toBeFalsy();
    }
  });

  it('rechazado, cancelado y devuelto son estados finales', () => {
    for (const e of ['rechazado', 'cancelado', 'devuelto'] as EstadoPedido[]) {
      expect(esEstadoFinal(e)).toBe(true);
      expect(accionesPara(e, 'admin')).toEqual([]);
    }
    expect(esEstadoFinal('en_reclamacion')).toBe(false);
  });

  it('una reclamación se resuelve (→ entregado) o termina en devolución', () => {
    expect(
      accionesPara('en_reclamacion', 'vendedor')
        .map((t) => t.a)
        .sort(),
    ).toEqual(['devuelto', 'entregado']);
    expect(accionesPara('en_reclamacion', 'comprador')).toEqual([]);
  });

  it('el administrador nunca pierde una transición que tiene el vendedor', () => {
    for (const estado of ESTADOS_PEDIDO) {
      const deVendedor = accionesPara(estado, 'vendedor').map((t) => t.a);
      const deAdmin = accionesPara(estado, 'admin').map((t) => t.a);
      for (const a of deVendedor) expect(deAdmin).toContain(a);
    }
  });
});

describe('alcance y rol sobre un pedido', () => {
  const pedido = { compradorId: 'comprador-1', aliadoId: 'aliado-1' };
  const usuario = (roles: Rol[], extra: { id?: string; aliadoId?: string } = {}) => ({ id: 'u', roles, ...extra });

  it('el administrador ve todo', () => {
    expect(puedeVerPedido(usuario(['admin']), pedido)).toBe(true);
  });

  it('el vendedor solo ve los pedidos de su tienda', () => {
    expect(puedeVerPedido(usuario(['vendedor'], { aliadoId: 'aliado-1' }), pedido)).toBe(true);
    expect(puedeVerPedido(usuario(['vendedor'], { aliadoId: 'aliado-2' }), pedido)).toBe(false);
    expect(puedeVerPedido(usuario(['vendedor']), pedido)).toBe(false);
  });

  it('el comprador solo ve los suyos', () => {
    expect(puedeVerPedido(usuario(['comprador'], { id: 'comprador-1' }), pedido)).toBe(true);
    expect(puedeVerPedido(usuario(['comprador'], { id: 'otro' }), pedido)).toBe(false);
  });

  it('transportador y profesional no ven pedidos', () => {
    expect(puedeVerPedido(usuario(['transportador']), pedido)).toBe(false);
    expect(puedeVerPedido(usuario(['profesional']), pedido)).toBe(false);
  });

  it('determina el rol con el que se actúa sobre el pedido', () => {
    expect(rolEnPedido(usuario(['admin']), pedido)).toBe('admin');
    expect(rolEnPedido(usuario(['vendedor'], { aliadoId: 'aliado-1' }), pedido)).toBe('vendedor');
    expect(rolEnPedido(usuario(['comprador'], { id: 'comprador-1' }), pedido)).toBe('comprador');
  });
});

describe('efectos de cada cambio de estado', () => {
  it('descuenta inventario al confirmar', () => {
    expect(efectoInventario('aceptado', 'confirmado')).toBe(-1);
  });

  it('repone inventario si se cancela o devuelve un pedido que ya había descontado', () => {
    expect(efectoInventario('confirmado', 'cancelado')).toBe(1);
    expect(efectoInventario('entregado', 'devuelto')).toBe(1);
    expect(efectoInventario('en_reclamacion', 'devuelto')).toBe(1);
  });

  it('no toca el inventario si el pedido nunca descontó', () => {
    expect(efectoInventario('creado', 'cancelado')).toBe(0);
    expect(efectoInventario('aceptado', 'cancelado')).toBe(0);
    expect(efectoInventario('creado', 'aceptado')).toBe(0);
    expect(efectoInventario('confirmado', 'entregado')).toBe(0);
  });

  it('la comisión se confirma al entregar, se anula si no se completa y se suspende en reclamación', () => {
    expect(efectoComision('entregado')).toEqual({ accion: 'confirmar' });
    for (const e of ['cancelado', 'rechazado', 'devuelto'] as EstadoPedido[])
      expect(efectoComision(e)).toEqual({ accion: 'anular' });
    expect(efectoComision('en_reclamacion')).toEqual({ accion: 'suspender' });
    expect(efectoComision('aceptado')).toBeNull();
    expect(efectoComision('confirmado')).toBeNull();
  });
});
