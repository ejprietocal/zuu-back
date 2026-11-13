import { describe, expect, it } from 'vitest';
import {
  diasEntre,
  diasRestantes,
  esDiaValido,
  esMesValido,
  estadoEfectivo,
  hoyEnBogota,
  isoColombia,
  mesDe,
  mesesEntre,
  mesesHasta,
  periodoDeRenovacion,
  primerDiaDelMesSiguiente,
  resolverRangoMeses,
  sumarDias,
  sumarMeses,
  venceDesde,
  venceProximamente,
} from './vigencia.js';

describe('días y fechas', () => {
  it('reconoce los días que existen en el calendario', () => {
    expect(esDiaValido('2026-11-12')).toBe(true);
    expect(esDiaValido('2028-02-29')).toBe(true);
    expect(esDiaValido('2026-02-29')).toBe(false);
    expect(esDiaValido('2026-02-31')).toBe(false);
    expect(esDiaValido('12/11/2026')).toBe(false);
    expect(esDiaValido(undefined)).toBe(false);
    expect(esDiaValido(20261112)).toBe(false);
  });

  it('hoy es el día calendario de Colombia (UTC-5), no el del servidor', () => {
    expect(hoyEnBogota(new Date('2026-11-13T03:04:00Z'))).toBe('2026-11-12');
    expect(hoyEnBogota(new Date('2026-11-12T04:59:59Z'))).toBe('2026-11-11');
    expect(hoyEnBogota(new Date('2026-11-12T05:00:00Z'))).toBe('2026-11-12');
  });

  it('suma días y los cuenta entre dos fechas', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(diasEntre('2026-11-12', '2026-11-20')).toBe(8);
    expect(diasEntre('2026-11-20', '2026-11-12')).toBe(-8);
    expect(diasEntre('2026-11-12', '2026-11-12')).toBe(0);
  });

  it('suma meses y, si el mes de llegada es más corto, queda en su último día', () => {
    expect(sumarMeses('2026-03-05', 1)).toBe('2026-04-05');
    expect(sumarMeses('2026-11-15', 3)).toBe('2027-02-15');
    expect(sumarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(sumarMeses('2028-01-31', 1)).toBe('2028-02-29');
    expect(sumarMeses('2026-12-31', 2)).toBe('2027-02-28');
    expect(sumarMeses('2026-03-05', 24)).toBe('2028-03-05');
  });

  it('el último día vigente es el anterior al aniversario', () => {
    expect(venceDesde('2026-03-05', 1)).toBe('2026-04-04');
    expect(venceDesde('2026-01-01', 12)).toBe('2026-12-31');
    expect(venceDesde('2026-01-31', 1)).toBe('2026-02-27');
    expect(venceDesde('2026-11-12', 6)).toBe('2027-05-11');
  });

  it('formatea meses e instantes', () => {
    expect(mesDe('2026-11-12')).toBe('2026-11');
    expect(primerDiaDelMesSiguiente('2026-11')).toBe('2026-12-01');
    expect(primerDiaDelMesSiguiente('2026-12')).toBe('2027-01-01');
    expect(esMesValido('2026-11')).toBe(true);
    expect(esMesValido('2026-13')).toBe(false);
    expect(esMesValido('2026-1')).toBe(false);
    expect(isoColombia(new Date('2026-11-13T03:04:00.000Z'))).toBe('2026-11-12T22:04:00.000-05:00');
  });
});

describe('meses', () => {
  it('lista los meses que terminan en uno dado, cruzando el año', () => {
    expect(mesesHasta('2026-11', 3)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(mesesHasta('2026-02', 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(mesesHasta('2026-11', 12)).toHaveLength(12);
    expect(mesesHasta('2026-11', 12)[0]).toBe('2025-12');
  });

  it('lista los meses entre dos extremos inclusivos', () => {
    expect(mesesEntre('2026-09', '2026-11')).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(mesesEntre('2026-11', '2026-11')).toEqual(['2026-11']);
    expect(mesesEntre('2026-11', '2026-09')).toEqual([]);
  });
});

describe('estado efectivo y días restantes', () => {
  it('una activa que ya pasó su último día es vencida; hasta ese día sigue activa', () => {
    expect(estadoEfectivo('activa', '2026-11-11', '2026-11-12')).toBe('vencida');
    expect(estadoEfectivo('activa', '2026-11-12', '2026-11-12')).toBe('activa');
    expect(estadoEfectivo('activa', '2026-12-01', '2026-11-12')).toBe('activa');
  });

  it('los demás estados no cambian, aunque tengan fecha', () => {
    expect(estadoEfectivo('solicitada', null, '2026-11-12')).toBe('solicitada');
    expect(estadoEfectivo('rechazada', null, '2026-11-12')).toBe('rechazada');
    expect(estadoEfectivo('cancelada', '2020-01-01', '2026-11-12')).toBe('cancelada');
  });

  it('cuenta los días hasta el vencimiento (negativo si ya venció) solo si conserva vigencia', () => {
    expect(diasRestantes('activa', '2026-11-20', '2026-11-12')).toBe(8);
    expect(diasRestantes('activa', '2026-11-12', '2026-11-12')).toBe(0);
    expect(diasRestantes('vencida', '2026-11-09', '2026-11-12')).toBe(-3);
    expect(diasRestantes('solicitada', null, '2026-11-12')).toBeNull();
    expect(diasRestantes('cancelada', '2026-11-20', '2026-11-12')).toBeNull();
    expect(diasRestantes('activa', null, '2026-11-12')).toBeNull();
  });

  it('«por vencer» solo cuenta las vigentes que vencen dentro del plazo', () => {
    expect(venceProximamente('2026-11-20', '2026-11-12', 30)).toBe(true);
    expect(venceProximamente('2026-12-12', '2026-11-12', 30)).toBe(true);
    expect(venceProximamente('2026-12-13', '2026-11-12', 30)).toBe(false);
    expect(venceProximamente('2026-11-11', '2026-11-12', 30)).toBe(false);
  });
});

describe('renovación', () => {
  it('si sigue vigente, el nuevo periodo empalma justo después del vencimiento', () => {
    expect(periodoDeRenovacion('2026-11-20', '2026-11-12', 1)).toEqual({ desde: '2026-11-21', hasta: '2026-12-20' });
    expect(periodoDeRenovacion('2026-11-12', '2026-11-12', 1)).toEqual({ desde: '2026-11-13', hasta: '2026-12-12' });
  });

  it('si ya venció, cuenta desde hoy', () => {
    expect(periodoDeRenovacion('2026-11-01', '2026-11-12', 1)).toEqual({ desde: '2026-11-12', hasta: '2026-12-11' });
    expect(periodoDeRenovacion('2026-11-11', '2026-11-12', 6)).toEqual({ desde: '2026-11-12', hasta: '2027-05-11' });
  });
});

describe('rango de meses de un reporte', () => {
  it('sin valores, los últimos 12 meses terminando en el mes actual', () => {
    expect(resolverRangoMeses(undefined, undefined, '2026-11-12')).toEqual({ desde: '2025-12', hasta: '2026-11' });
  });

  it('completa el extremo que falte', () => {
    expect(resolverRangoMeses('2026-03', undefined, '2026-11-12')).toEqual({ desde: '2026-03', hasta: '2026-11' });
    expect(resolverRangoMeses(undefined, '2026-05', '2026-11-12')).toEqual({ desde: '2025-06', hasta: '2026-05' });
  });

  it('rechaza formato, orden y rangos demasiado largos', () => {
    expect(resolverRangoMeses('2026-13', undefined, '2026-11-12')).toEqual({ error: 'El periodo debe tener el formato AAAA-MM.' });
    expect(resolverRangoMeses('noviembre', undefined, '2026-11-12')).toHaveProperty('error');
    expect(resolverRangoMeses('2026-05', '2026-03', '2026-11-12')).toEqual({
      error: 'El mes inicial no puede ser posterior al final.',
    });
    expect(resolverRangoMeses('2020-01', '2026-11', '2026-11-12')).toEqual({
      error: 'El periodo no puede pasar de 60 meses.',
    });
  });
});
