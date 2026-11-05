import { diaColombia, diasDelRango, enRango, rangoAnterior, rangoDe, sumarDias } from './periodos.js';

describe('periodos del panel (hora de Colombia)', () => {
  it('toma el día calendario de Bogotá aunque el instante venga en UTC', () => {
    // 02:30 UTC del 5 de noviembre = 21:30 del 4 de noviembre en Colombia.
    expect(diaColombia('2026-11-05T02:30:00Z')).toBe('2026-11-04');
    expect(diaColombia(new Date('2026-11-05T04:59:59Z'))).toBe('2026-11-04');
    expect(diaColombia(new Date('2026-11-05T05:00:00Z'))).toBe('2026-11-05');
    expect(diaColombia('2026-10-11T14:00:00-05:00')).toBe('2026-10-11');
  });

  it('suma y resta días cruzando meses, años y bisiestos', () => {
    expect(sumarDias('2026-11-04', -6)).toBe('2026-10-29');
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('7d y 30d terminan hoy e incluyen hoy', () => {
    const ahora = new Date('2026-11-04T15:00:00Z'); // 10:00 en Colombia
    expect(rangoDe('7d', ahora)).toEqual({ desde: '2026-10-29', hasta: '2026-11-04', dias: 7 });
    expect(rangoDe('30d', ahora)).toEqual({ desde: '2026-10-06', hasta: '2026-11-04', dias: 30 });
  });

  it('mes va del día 1 del mes en curso hasta hoy', () => {
    expect(rangoDe('mes', new Date('2026-11-04T15:00:00Z'))).toEqual({
      desde: '2026-11-01',
      hasta: '2026-11-04',
      dias: 4,
    });
    expect(rangoDe('mes', new Date('2026-11-01T06:00:00Z'))).toEqual({
      desde: '2026-11-01',
      hasta: '2026-11-01',
      dias: 1,
    });
  });

  it('«hoy» es el de Colombia: a las 21:00 del 4 (02:00 UTC del 5) sigue siendo el 4', () => {
    expect(rangoDe('7d', new Date('2026-11-05T02:00:00Z')).hasta).toBe('2026-11-04');
    // Y el primer día del mes en Colombia todavía es el mes anterior en UTC.
    expect(rangoDe('mes', new Date('2026-12-01T03:00:00Z'))).toEqual({
      desde: '2026-11-01',
      hasta: '2026-11-30',
      dias: 30,
    });
  });

  it('el periodo anterior es contiguo y de la misma duración', () => {
    const r = rangoDe('30d', new Date('2026-11-04T15:00:00Z'));
    expect(rangoAnterior(r)).toEqual({ desde: '2026-09-06', hasta: '2026-10-05', dias: 30 });
    const mes = rangoDe('mes', new Date('2026-11-04T15:00:00Z'));
    expect(rangoAnterior(mes)).toEqual({ desde: '2026-10-28', hasta: '2026-10-31', dias: 4 });
  });

  it('lista cada día del rango y sabe si un día cae dentro', () => {
    const r = { desde: '2026-10-30', hasta: '2026-11-02' };
    expect(diasDelRango(r)).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
    expect(enRango('2026-10-30', r)).toBe(true);
    expect(enRango('2026-11-02', r)).toBe(true);
    expect(enRango('2026-11-03', r)).toBe(false);
    expect(enRango('2026-10-29', r)).toBe(false);
  });
});
