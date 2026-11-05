import { rangoAnterior, rangoDe } from './periodos.js';
import { serieDiaria, totalEnRango, visitasEstimadas, type VentaDia } from './ventas.js';

describe('ventas del panel del vendedor', () => {
  const ahora = new Date('2026-11-04T15:00:00Z');
  const rango = rangoDe('30d', ahora); // 2026-10-06 … 2026-11-04
  const previo = rangoAnterior(rango); // 2026-09-06 … 2026-10-05
  const dias: VentaDia[] = [
    { fecha: '2026-09-20', ventas: 500_000, pedidos: 1 },
    { fecha: '2026-10-11', ventas: 2_000_000, pedidos: 1 },
    { fecha: '2026-10-11', ventas: 300_000, pedidos: 2 }, // la base ya agrupa, pero la función suma si llegan repetidos
    { fecha: '2026-11-04', ventas: 100_000, pedidos: 1 },
    { fecha: '2026-08-01', ventas: 999_999, pedidos: 9 }, // fuera de ambos periodos
  ];

  it('suma solo los días del periodo pedido', () => {
    expect(totalEnRango(dias, rango)).toEqual({ total: 2_400_000, pedidos: 4 });
    expect(totalEnRango(dias, previo)).toEqual({ total: 500_000, pedidos: 1 });
    expect(totalEnRango([], rango)).toEqual({ total: 0, pedidos: 0 });
  });

  it('la serie trae un punto por día del rango, con ceros donde no hubo ventas', () => {
    const serie = serieDiaria(dias, rango);
    expect(serie).toHaveLength(30);
    expect(serie[0]).toEqual({ fecha: '2026-10-06', ventas: 0, pedidos: 0 });
    expect(serie.at(-1)).toEqual({ fecha: '2026-11-04', ventas: 100_000, pedidos: 1 });
    expect(serie.find((p) => p.fecha === '2026-10-11')).toEqual({ fecha: '2026-10-11', ventas: 2_300_000, pedidos: 3 });
    // La serie es solo ventas reales: nada de puntos de ejemplo.
    expect(serie.every((p) => !('ejemplo' in p))).toBe(true);
    expect(serie.reduce((s, p) => s + p.ventas, 0)).toBe(totalEnRango(dias, rango).total);
  });

  it('un rango de un solo día (mes recién empezado) da un solo punto', () => {
    const r = rangoDe('mes', new Date('2026-11-01T10:00:00Z'));
    expect(serieDiaria([], r)).toEqual([{ fecha: '2026-11-01', ventas: 0, pedidos: 0 }]);
  });
});

describe('visitasEstimadas', () => {
  const ahora = new Date('2026-11-04T15:00:00Z');

  it('usa el promedio diario de la vida de la tienda por los días del periodo', () => {
    // 1.840 visitas en ~288 días (desde el 20 de enero) ≈ 6,4 al día → 30 días ≈ 192
    expect(visitasEstimadas(1840, '2026-01-20T09:00:00-05:00', ahora, 30)).toBe(192);
  });

  it('una tienda muy nueva se promedia sobre 30 días como mínimo (no infla el periodo)', () => {
    expect(visitasEstimadas(300, '2026-11-02T09:00:00-05:00', ahora, 7)).toBe(70);
  });

  it('es determinista y cero sin visitas', () => {
    expect(visitasEstimadas(0, '2026-01-20T09:00:00-05:00', ahora, 30)).toBe(0);
    expect(visitasEstimadas(500, new Date('2026-01-01T00:00:00Z'), ahora, 7)).toBe(
      visitasEstimadas(500, new Date('2026-01-01T00:00:00Z'), ahora, 7),
    );
  });
});
