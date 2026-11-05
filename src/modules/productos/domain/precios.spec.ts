import { estadoStock, precioPorVolumen } from './precios.js';

const huevo = {
  precio: 16_500,
  preciosVolumen: [
    { cantidadMinima: 10, precio: 16_200 },
    { cantidadMinima: 50, precio: 15_800 },
    { cantidadMinima: 100, precio: 15_500 },
  ],
};

describe('precioPorVolumen', () => {
  it('usa el precio base por debajo del primer tramo', () => {
    expect(precioPorVolumen(huevo, 1)).toBe(16_500);
    expect(precioPorVolumen(huevo, 9)).toBe(16_500);
  });

  it('el tramo aplica desde su cantidad mínima (inclusive)', () => {
    expect(precioPorVolumen(huevo, 10)).toBe(16_200);
    expect(precioPorVolumen(huevo, 49)).toBe(16_200);
    expect(precioPorVolumen(huevo, 50)).toBe(15_800);
  });

  it('usa el tramo más alto alcanzado', () => {
    expect(precioPorVolumen(huevo, 100)).toBe(15_500);
    expect(precioPorVolumen(huevo, 5_000)).toBe(15_500);
  });

  it('funciona con los tramos desordenados y sin tramos', () => {
    expect(
      precioPorVolumen(
        {
          precio: 100,
          preciosVolumen: [
            { cantidadMinima: 50, precio: 80 },
            { cantidadMinima: 10, precio: 90 },
          ],
        },
        60,
      ),
    ).toBe(80);
    expect(precioPorVolumen({ precio: 100, preciosVolumen: [] }, 999)).toBe(100);
  });

  it('no modifica el arreglo recibido', () => {
    const tramos = [
      { cantidadMinima: 50, precio: 80 },
      { cantidadMinima: 10, precio: 90 },
    ];
    precioPorVolumen({ precio: 100, preciosVolumen: tramos }, 60);
    expect(tramos.map((t) => t.cantidadMinima)).toEqual([50, 10]);
  });
});

describe('estadoStock', () => {
  it('agotado, bajo y disponible', () => {
    expect(estadoStock({ cantidad: 0, umbralBajo: 10 })).toBe('agotado');
    expect(estadoStock({ cantidad: 10, umbralBajo: 10 })).toBe('bajo');
    expect(estadoStock({ cantidad: 11, umbralBajo: 10 })).toBe('disponible');
  });
});
