import { ESTADOS_PEDIDO } from '../../../common/types/dominio.js';
import {
  completarComisionesPorEstado,
  completarPedidosPorEstado,
  completarRoles,
  esVenta,
  etiquetaMes,
  ORDEN_ESTADOS_PEDIDO,
  repartirComision,
  resumirComisiones,
  sumarEstadosComision,
  totalesDeVentas,
  ventasPorAliado,
  ventasPorCategoria,
  ventasPorPeriodo,
  type PedidoVenta,
} from './agregaciones.js';

/*
 * Mismos datos y resultados esperados que `zuu-front/src/app/mocks/admin-agregaciones.spec.ts` (la definición de
 * referencia), traducidos a las filas que arma el repositorio.
 *
 * P1 sep: aliado A, 1.000.000 (30.000) · P2 oct: aliado A, 2.000.000 (60.000)
 * P3 oct: aliado B, mezcla avicultura/piscicultura 1.000.000 (30.000)
 */
const P1: PedidoVenta = {
  id: 'P1',
  mes: '2026-09',
  aliadoId: 'A',
  aliadoNombre: 'Aliado A',
  subtotal: 1_000_000,
  comision: 30_000,
  items: [{ categoriaId: 'avi', categoriaNombre: 'Avicultura', subtotal: 1_000_000 }],
};
const P2: PedidoVenta = {
  id: 'P2',
  mes: '2026-10',
  aliadoId: 'A',
  aliadoNombre: 'Aliado A',
  subtotal: 2_000_000,
  comision: 60_000,
  items: [{ categoriaId: 'avi', categoriaNombre: 'Avicultura', subtotal: 2_000_000 }],
};
const P3: PedidoVenta = {
  id: 'P3',
  mes: '2026-10',
  aliadoId: 'B',
  aliadoNombre: 'Aliado B',
  subtotal: 1_000_000,
  comision: 30_000,
  items: [
    { categoriaId: 'avi', categoriaNombre: 'Avicultura', subtotal: 600_000 },
    { categoriaId: 'pisc', categoriaNombre: 'Piscicultura', subtotal: 400_000 },
  ],
};
const VENTAS = [P1, P2, P3];

describe('qué cuenta como venta', () => {
  it('solo los pedidos confirmados, entregados o en reclamación', () => {
    expect(ESTADOS_PEDIDO.filter((estado) => esVenta(estado))).toEqual(['confirmado', 'entregado', 'en_reclamacion']);
  });
});

describe('etiquetas', () => {
  it('escribe el mes abreviado en español', () => {
    expect(etiquetaMes('2026-09')).toBe('sep 2026');
    expect(etiquetaMes('2027-01')).toBe('ene 2027');
  });
});

describe('ventas por periodo, aliado y categoría', () => {
  it('agrupa por periodo en orden cronológico', () => {
    expect(ventasPorPeriodo(VENTAS).map((f) => [f.clave, f.pedidos, f.ventas, f.comisiones, f.netoAliados])).toEqual([
      ['2026-09', 1, 1_000_000, 30_000, 970_000],
      ['2026-10', 2, 3_000_000, 90_000, 2_910_000],
    ]);
  });

  it('agrupa por aliado de mayor a menor venta', () => {
    expect(ventasPorAliado(VENTAS).map((f) => [f.etiqueta, f.pedidos, f.ventas, f.comisiones])).toEqual([
      ['Aliado A', 2, 3_000_000, 90_000],
      ['Aliado B', 1, 1_000_000, 30_000],
    ]);
  });

  it('desempata por nombre cuando las ventas son iguales', () => {
    const iguales: PedidoVenta[] = [
      { ...P2, id: 'X', aliadoId: 'Z', aliadoNombre: 'Zeta' },
      { ...P2, id: 'Y', aliadoId: 'Y', aliadoNombre: 'Álamo' },
    ];
    expect(ventasPorAliado(iguales).map((f) => f.etiqueta)).toEqual(['Álamo', 'Zeta']);
  });

  it('reparte un pedido con varias categorías en proporción y la suma cuadra con el total', () => {
    const filas = ventasPorCategoria(VENTAS);
    const avi = filas.find((f) => f.etiqueta === 'Avicultura')!;
    const pisc = filas.find((f) => f.etiqueta === 'Piscicultura')!;
    expect(avi.ventas).toBe(3_600_000);
    expect(pisc.ventas).toBe(400_000);
    expect(avi.comisiones).toBe(30_000 + 60_000 + 18_000);
    expect(pisc.comisiones).toBe(12_000);
    expect(avi.pedidos).toBe(3);
    expect(pisc.pedidos).toBe(1);
    expect(filas.reduce((s, f) => s + f.comisiones, 0)).toBe(120_000);
    expect(filas.reduce((s, f) => s + f.ventas, 0)).toBe(4_000_000);
    // mayor venta primero
    expect(filas.map((f) => f.etiqueta)).toEqual(['Avicultura', 'Piscicultura']);
  });

  it('los totales cuadran por periodo, aliado y categoría y el ticket promedio se redondea', () => {
    const porAliado = ventasPorAliado(VENTAS);
    const totales = totalesDeVentas(porAliado, VENTAS.length);
    expect(totales).toEqual({
      pedidos: 3,
      ventas: 4_000_000,
      comisiones: 120_000,
      netoAliados: 3_880_000,
      ticketPromedio: 1_333_333,
    });
    const suma = (filas: { ventas: number; comisiones: number }[]) => [
      filas.reduce((s, f) => s + f.ventas, 0),
      filas.reduce((s, f) => s + f.comisiones, 0),
    ];
    for (const filas of [ventasPorPeriodo(VENTAS), porAliado, ventasPorCategoria(VENTAS)]) {
      expect(suma(filas)).toEqual([totales.ventas, totales.comisiones]);
    }
  });

  it('sin ventas los totales quedan en cero (sin dividir entre cero)', () => {
    expect(totalesDeVentas(ventasPorAliado([]), 0)).toEqual({
      pedidos: 0,
      ventas: 0,
      comisiones: 0,
      netoAliados: 0,
      ticketPromedio: 0,
    });
    expect(ventasPorPeriodo([])).toEqual([]);
    expect(ventasPorCategoria([])).toEqual([]);
  });

  it('el caso del plan: ZA-2026-0002, venta $2.000.000 × 3 % = $60.000, neto $1.940.000', () => {
    const [fila] = ventasPorAliado([P2]);
    expect(fila).toMatchObject({ pedidos: 1, ventas: 2_000_000, comisiones: 60_000, netoAliados: 1_940_000 });
  });
});

describe('repartirComision', () => {
  it('reparte en proporción y el último ítem recibe el redondeo', () => {
    // 100 pesos de comisión entre 3 ítems iguales: 33 + 33 + 34
    expect(repartirComision(100, [10, 10, 10], 30)).toEqual([33, 33, 34]);
    expect(repartirComision(30_000, [600_000, 400_000], 1_000_000)).toEqual([18_000, 12_000]);
  });

  it('siempre suma exactamente la comisión', () => {
    for (const [comision, subtotales] of [
      [7, [1, 1, 1]],
      [1_001, [333, 333, 334]],
      [123_457, [5, 17, 29, 41]],
    ] as [number, number[]][]) {
      const total = subtotales.reduce((s, x) => s + x, 0);
      const partes = repartirComision(comision, subtotales, total);
      expect(partes.reduce((s, x) => s + x, 0)).toBe(comision);
    }
  });

  it('un pedido de un solo ítem se queda con toda la comisión; sin base, todo al último', () => {
    expect(repartirComision(60_000, [2_000_000], 2_000_000)).toEqual([60_000]);
    expect(repartirComision(500, [0, 0], 0)).toEqual([0, 500]);
  });
});

describe('completar los conteos', () => {
  it('siempre devuelve los cinco estados de comisión en orden de ciclo de vida', () => {
    const filas = completarComisionesPorEstado([{ estado: 'pagada', cantidad: 1, base: 7_226_000, valor: 216_780 }]);
    expect(filas.map((f) => f.estado)).toEqual(['pendiente', 'confirmada', 'ajustada', 'pagada', 'anulada']);
    expect(filas.find((f) => f.estado === 'pagada')?.valor).toBe(216_780);
    expect(filas.find((f) => f.estado === 'ajustada')).toEqual({ estado: 'ajustada', cantidad: 0, base: 0, valor: 0 });
  });

  it('siempre devuelve los ocho estados del pedido en el orden del panel', () => {
    const filas = completarPedidosPorEstado([{ estado: 'entregado', cantidad: 2, valor: 9_226_000 }]);
    expect(filas.map((f) => f.estado)).toEqual([
      'creado',
      'aceptado',
      'confirmado',
      'entregado',
      'rechazado',
      'cancelado',
      'devuelto',
      'en_reclamacion',
    ]);
    expect(filas.find((f) => f.estado === 'entregado')?.cantidad).toBe(2);
    // El orden del panel cubre exactamente los estados del dominio.
    expect([...ORDEN_ESTADOS_PEDIDO].sort()).toEqual([...ESTADOS_PEDIDO].sort());
  });

  it('siempre devuelve todos los roles, en el orden de ROLES (con «anfitrion» al final)', () => {
    const filas = completarRoles([{ rol: 'vendedor', total: 7, activos: 6 }]);
    expect(filas.map((f) => f.rol)).toEqual(['comprador', 'vendedor', 'admin', 'transportador', 'profesional', 'anfitrion']);
    expect(filas.find((f) => f.rol === 'admin')).toEqual({ rol: 'admin', total: 0, activos: 0 });
  });
});

describe('comisiones', () => {
  const porEstado = completarComisionesPorEstado([
    { estado: 'pendiente', cantidad: 2, base: 500_000, valor: 15_000 },
    { estado: 'confirmada', cantidad: 1, base: 2_000_000, valor: 60_000 },
    { estado: 'ajustada', cantidad: 1, base: 864_000, valor: 25_920 },
    { estado: 'pagada', cantidad: 1, base: 7_226_000, valor: 216_780 },
    { estado: 'anulada', cantidad: 2, base: 6_183_000, valor: 0 },
  ]);

  it('el total generado no cuenta las anuladas; por pagar = confirmadas + ajustadas', () => {
    expect(resumirComisiones(porEstado)).toEqual({
      totalGenerado: 15_000 + 60_000 + 25_920 + 216_780,
      porPagar: 60_000 + 25_920,
      pagado: 216_780,
    });
  });

  it('suma cantidad y valor de los estados pedidos', () => {
    expect(sumarEstadosComision(porEstado, ['confirmada', 'ajustada'])).toEqual({ cantidad: 2, valor: 85_920 });
    expect(sumarEstadosComision(porEstado, [])).toEqual({ cantidad: 0, valor: 0 });
  });
});
