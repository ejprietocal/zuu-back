import { describe, expect, it } from 'vitest';
import { validarConfig } from './config.js';

describe('validarConfig', () => {
  it('acepta el rango inicial y un rango de un solo precio', () => {
    expect(validarConfig({ precioMinimo: 19_900, precioMaximo: 39_900, exigirMembresia: true })).toEqual({});
    expect(validarConfig({ precioMinimo: 30_000, precioMaximo: 30_000, exigirMembresia: false })).toEqual({});
  });

  it('el máximo no puede ser menor que el mínimo', () => {
    expect(validarConfig({ precioMinimo: 40_000, precioMaximo: 30_000, exigirMembresia: true })['precioMaximo']).toContain(
      'no puede ser menor',
    );
  });

  it('los precios son enteros no negativos y el interruptor, booleano', () => {
    const e = validarConfig({ precioMinimo: -1, precioMaximo: 1.5, exigirMembresia: 'si' as never });
    expect(Object.keys(e).sort()).toEqual(['exigirMembresia', 'precioMaximo', 'precioMinimo']);
  });
});
