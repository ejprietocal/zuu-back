import { describe, expect, it } from 'vitest';
import { normalizarPago, validarPago, type PagoEntrada } from './pagos.js';

const HOY = '2026-11-12';

const pago = (extra: Partial<PagoEntrada> = {}): PagoEntrada => ({
  meses: 3,
  metodo: 'transferencia',
  monto: 89_700,
  referencia: 'REF-1',
  pagadoEn: '2026-11-10',
  ...extra,
});

const errores = (extra: Partial<PagoEntrada> = {}): Record<string, string> =>
  validarPago(normalizarPago(pago(extra), HOY), HOY);

describe('normalizarPago', () => {
  it('sin fecha, el pago es de hoy; recorta los textos', () => {
    const n = normalizarPago(pago({ pagadoEn: undefined, referencia: '  REF  ', metodo: ' nequi ' }), HOY);
    expect(n.pagadoEn).toBe(HOY);
    expect(n.referencia).toBe('REF');
    expect(n.metodo).toBe('nequi');
  });
});

describe('validarPago', () => {
  it('acepta un pago correcto, uno de hoy y uno de cortesía con monto 0', () => {
    expect(errores()).toEqual({});
    expect(errores({ pagadoEn: HOY })).toEqual({});
    expect(errores({ metodo: 'cortesia', monto: 0 })).toEqual({});
    expect(errores({ referencia: undefined, pagadoEn: undefined })).toEqual({});
  });

  it('los meses van de 1 a 24, enteros', () => {
    expect(errores({ meses: 0 })['meses']).toBeDefined();
    expect(errores({ meses: 25 })['meses']).toBeDefined();
    expect(errores({ meses: 1.5 })['meses']).toBeDefined();
    expect(errores({ meses: undefined })['meses']).toBeDefined();
    expect(errores({ meses: 24 })).toEqual({});
  });

  it('el método debe estar en el vocabulario', () => {
    expect(errores({ metodo: 'bitcoin' })['metodo']).toBeDefined();
    expect(errores({ metodo: undefined })['metodo']).toBeDefined();
    for (const m of ['transferencia', 'nequi', 'daviplata', 'efectivo', 'cortesia', 'otro'])
      expect(errores({ metodo: m, monto: 0 })['metodo']).toBeUndefined();
  });

  it('el monto es un entero de 0 en adelante, y una cortesía no tiene valor', () => {
    expect(errores({ monto: -1 })['monto']).toBeDefined();
    expect(errores({ monto: 1.5 })['monto']).toBeDefined();
    expect(errores({ monto: undefined })['monto']).toBeDefined();
    expect(errores({ monto: 0 })).toEqual({});
    expect(errores({ metodo: 'cortesia', monto: 100 })['monto']).toContain('cortesía');
  });

  it('la referencia tiene tope y la fecha no puede ser futura ni imposible', () => {
    expect(errores({ referencia: 'x'.repeat(81) })['referencia']).toBeDefined();
    expect(errores({ pagadoEn: '2026-11-13' })['pagadoEn']).toBe('La fecha del pago no puede ser futura');
    expect(errores({ pagadoEn: '2026-02-31' })['pagadoEn']).toBe('Usa el formato AAAA-MM-DD');
    expect(errores({ pagadoEn: '12/11/2026' })['pagadoEn']).toBe('Usa el formato AAAA-MM-DD');
  });
});
