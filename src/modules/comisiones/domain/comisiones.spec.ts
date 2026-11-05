import { calcularComision, resolverPorcentaje, type ReglaComision } from './comisiones.js';

const reglas: ReglaComision[] = [
  { alcance: 'global', porcentaje: 3, activo: true },
  { alcance: 'aliado', aliadoId: 'aliado-vip', porcentaje: 2.5, activo: true },
  { alcance: 'categoria', categoriaId: 'maquinaria', porcentaje: 4, activo: true },
  { alcance: 'operacion', tipoOperacion: 'cotizacion', porcentaje: 3.5, activo: true },
];

describe('resolverPorcentaje (aliado → categoría → operación → global)', () => {
  it('usa la regla global cuando ninguna más específica aplica', () => {
    expect(resolverPorcentaje(reglas, { aliadoId: 'otro', categoriaId: 'avicultura', origen: 'carrito' })).toBe(3);
  });

  it('la regla de operación pesa más que la global', () => {
    expect(resolverPorcentaje(reglas, { aliadoId: 'otro', categoriaId: 'avicultura', origen: 'cotizacion' })).toBe(3.5);
  });

  it('la regla de categoría pesa más que la de operación', () => {
    expect(resolverPorcentaje(reglas, { aliadoId: 'otro', categoriaId: 'maquinaria', origen: 'cotizacion' })).toBe(4);
  });

  it('la regla del aliado pesa más que todas', () => {
    expect(
      resolverPorcentaje(reglas, { aliadoId: 'aliado-vip', categoriaId: 'maquinaria', origen: 'cotizacion' }),
    ).toBe(2.5);
  });

  it('ignora las reglas inactivas', () => {
    const conInactiva = reglas.map((r) => (r.alcance === 'aliado' ? { ...r, activo: false } : r));
    expect(
      resolverPorcentaje(conInactiva, { aliadoId: 'aliado-vip', categoriaId: 'avicultura', origen: 'carrito' }),
    ).toBe(3);
  });

  it('devuelve 0 si no hay ninguna regla aplicable', () => {
    expect(resolverPorcentaje([], { aliadoId: 'a', categoriaId: 'c', origen: 'carrito' })).toBe(0);
  });

  it('acepta valores null de la base de datos como «sin objetivo»', () => {
    const deBd: ReglaComision[] = [
      { alcance: 'global', aliadoId: null, categoriaId: null, tipoOperacion: null, porcentaje: 3, activo: true },
      { alcance: 'aliado', aliadoId: 'x', categoriaId: null, tipoOperacion: null, porcentaje: 1, activo: true },
    ];
    expect(resolverPorcentaje(deBd, { aliadoId: 'y', categoriaId: 'c', origen: 'carrito' })).toBe(3);
  });
});

describe('calcularComision', () => {
  it('caso del plan: venta $2.000.000 al 3 % → comisión $60.000, neto $1.940.000', () => {
    expect(calcularComision(2_000_000, 3)).toEqual({ valor: 60_000, netoAliado: 1_940_000 });
  });

  it('redondea al peso', () => {
    expect(calcularComision(1_234_567, 2.5)).toEqual({ valor: 30_864, netoAliado: 1_203_703 });
  });

  it('con 0 % no cobra comisión', () => {
    expect(calcularComision(500_000, 0)).toEqual({ valor: 0, netoAliado: 500_000 });
  });
});
