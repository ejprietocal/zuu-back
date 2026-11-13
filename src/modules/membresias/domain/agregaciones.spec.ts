import { describe, expect, it } from 'vitest';
import { completarPorRol, reporteDeIngresos, serieDeIngresos, type PagoReporte } from './agregaciones.js';

describe('serieDeIngresos', () => {
  it('trae todos los meses pedidos, con cero donde no hubo pagos', () => {
    const s = serieDeIngresos([{ periodo: '2026-10', ingresos: 59_800 }], ['2026-09', '2026-10', '2026-11']);
    expect(s).toEqual([
      { periodo: '2026-09', ingresos: 0 },
      { periodo: '2026-10', ingresos: 59_800 },
      { periodo: '2026-11', ingresos: 0 },
    ]);
  });

  it('ignora los meses fuera del rango', () => {
    expect(serieDeIngresos([{ periodo: '2020-01', ingresos: 1 }], ['2026-11'])).toEqual([{ periodo: '2026-11', ingresos: 0 }]);
  });
});

describe('completarPorRol', () => {
  it('siempre devuelve los 4 roles, en el orden del vocabulario', () => {
    const f = completarPorRol([{ rol: 'profesional', activas: 2, mrr: 59_800 }]);
    expect(f.map((x) => x.rol)).toEqual(['vendedor', 'anfitrion', 'profesional', 'transportador']);
    expect(f[2]).toEqual({ rol: 'profesional', activas: 2, mrr: 59_800 });
    expect(f[0]).toEqual({ rol: 'vendedor', activas: 0, mrr: 0 });
  });

  it('descarta roles ajenos', () => {
    expect(completarPorRol([{ rol: 'comprador', activas: 9, mrr: 9 }]).every((x) => x.activas === 0)).toBe(true);
  });
});

describe('reporteDeIngresos', () => {
  const pagos: PagoReporte[] = [
    { periodo: '2026-09', monto: 29_900, planId: 'visible', planNombre: 'Visible', rol: 'vendedor' },
    { periodo: '2026-09', monto: 19_900, planId: 'esencial', planNombre: 'Esencial', rol: 'profesional' },
    { periodo: '2026-11', monto: 39_900, planId: 'premium', planNombre: 'Premium', rol: 'vendedor' },
    { periodo: '2026-11', monto: 0, planId: 'premium', planNombre: 'Premium', rol: 'anfitrion' },
    { periodo: '2025-01', monto: 99_999, planId: 'premium', planNombre: 'Premium', rol: 'vendedor' },
  ];

  it('suma por mes (con los meses sin pagos en cero), por plan y por rol, y descarta lo que cae fuera del rango', () => {
    const r = reporteDeIngresos(pagos, '2026-09', '2026-11');
    expect(r.total).toBe(89_700);
    expect(r.pagos).toBe(4);
    expect(r.porMes).toEqual([
      { periodo: '2026-09', ingresos: 49_800, pagos: 2 },
      { periodo: '2026-10', ingresos: 0, pagos: 0 },
      { periodo: '2026-11', ingresos: 39_900, pagos: 2 },
    ]);
  });

  it('ordena planes y roles de mayor a menor ingreso, y los 4 roles aparecen siempre', () => {
    const r = reporteDeIngresos(pagos, '2026-09', '2026-11');
    expect(r.porPlan.map((p) => p.nombre)).toEqual(['Premium', 'Visible', 'Esencial']);
    expect(r.porPlan[0]).toEqual({ planId: 'premium', nombre: 'Premium', ingresos: 39_900, pagos: 2 });
    expect(r.porRol.map((x) => x.rol)).toEqual(['vendedor', 'profesional', 'anfitrion', 'transportador']);
    expect(r.porRol[0]).toEqual({ rol: 'vendedor', ingresos: 69_800, pagos: 2 });
    expect(r.porRol.at(-1)).toEqual({ rol: 'transportador', ingresos: 0, pagos: 0 });
  });

  it('sin pagos devuelve ceros y la lista de meses completa', () => {
    const r = reporteDeIngresos([], '2026-10', '2026-11');
    expect(r).toMatchObject({ total: 0, pagos: 0, porPlan: [] });
    expect(r.porMes).toHaveLength(2);
    expect(r.porRol).toHaveLength(4);
  });
});
