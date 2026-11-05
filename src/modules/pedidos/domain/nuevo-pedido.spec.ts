import { ApiError } from '../../../common/exceptions/api-error.js';
import { alcanceDe } from './alcance.js';
import {
  armarLineas,
  consolidarItems,
  formatearCodigo,
  totalesPedido,
  VIGENCIA_COTIZACION_DIAS,
  type UnidadDisponible,
} from './nuevo-pedido.js';

const HUEVO: UnidadDisponible = {
  unidadId: 'u-huevo',
  productoId: 'p-huevo',
  categoriaId: 'c-avicultura',
  nombreProducto: 'Huevo AA',
  nombreUnidad: 'Cubeta x30',
  precio: 16_500,
  preciosVolumen: [
    { cantidadMinima: 10, precio: 16_200 },
    { cantidadMinima: 50, precio: 15_800 },
  ],
  stock: 100,
};
const ALIMENTO: UnidadDisponible = {
  unidadId: 'u-alimento',
  productoId: 'p-alimento',
  categoriaId: 'c-porcicultura',
  nombreProducto: 'Alimento cerdos',
  nombreUnidad: 'Bulto 40 kg',
  precio: 98_000,
  preciosVolumen: [],
  stock: 3,
};
const catalogo = new Map([HUEVO, ALIMENTO].map((u) => [u.unidadId, u]));

const errorDe = (fn: () => unknown): { codigo: string; mensaje: string } => {
  try {
    fn();
  } catch (e) {
    return (e as ApiError).getResponse() as { codigo: string; mensaje: string };
  }
  return { codigo: 'NO_LANZO', mensaje: '' };
};
const codigoDe = (fn: () => unknown): string => errorDe(fn).codigo;

describe('consolidarItems', () => {
  it('suma los renglones repetidos de la misma unidad y conserva el orden', () => {
    const r = consolidarItems([
      { productoId: 'p-huevo', unidadId: 'u-huevo', cantidad: 4 },
      { productoId: 'p-alimento', unidadId: 'u-alimento', cantidad: 1 },
      { productoId: 'p-huevo', unidadId: 'u-huevo', cantidad: 6 },
    ]);
    expect(r).toEqual([
      { productoId: 'p-huevo', unidadId: 'u-huevo', cantidad: 10 },
      { productoId: 'p-alimento', unidadId: 'u-alimento', cantidad: 1 },
    ]);
  });

  it('no modifica la lista original', () => {
    const original = [{ productoId: 'p-huevo', unidadId: 'u-huevo', cantidad: 4 }];
    consolidarItems([...original, ...original]);
    expect(original[0].cantidad).toBe(4);
  });
});

describe('armarLineas', () => {
  it('aplica el precio por volumen según la cantidad total pedida', () => {
    const [una, diez, cincuenta] = [1, 10, 50].map(
      (cantidad) => armarLineas([{ productoId: 'p-huevo', unidadId: 'u-huevo', cantidad }], catalogo)[0],
    );
    expect([una.precioUnitario, diez.precioUnitario, cincuenta.precioUnitario]).toEqual([16_500, 16_200, 15_800]);
    expect(cincuenta.subtotal).toBe(50 * 15_800);
    expect(cincuenta.categoriaId).toBe('c-avicultura');
  });

  it('los renglones repetidos suman cantidad y alcanzan el descuento por volumen', () => {
    const lineas = armarLineas(
      [
        { productoId: 'p-huevo', unidadId: 'u-huevo', cantidad: 6 },
        { productoId: 'p-huevo', unidadId: 'u-huevo', cantidad: 4 },
      ],
      catalogo,
    );
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toMatchObject({ cantidad: 10, precioUnitario: 16_200, subtotal: 162_000 });
  });

  it('SIN_STOCK cuando se pide más de lo que hay, con el mensaje del mock', () => {
    const items = [{ productoId: 'p-alimento', unidadId: 'u-alimento', cantidad: 4 }];
    expect(codigoDe(() => armarLineas(items, catalogo))).toBe('SIN_STOCK');
    expect(errorDe(() => armarLineas(items, catalogo)).mensaje).toBe('Solo quedan 3 bulto 40 kg de Alimento cerdos.');
  });

  it('el stock se valida contra la cantidad total aunque el renglón venga partido', () => {
    const partido = [
      { productoId: 'p-alimento', unidadId: 'u-alimento', cantidad: 2 },
      { productoId: 'p-alimento', unidadId: 'u-alimento', cantidad: 2 },
    ];
    expect(codigoDe(() => armarLineas(partido, catalogo))).toBe('SIN_STOCK');
  });

  it('permite pedir exactamente lo que hay', () => {
    const [linea] = armarLineas([{ productoId: 'p-alimento', unidadId: 'u-alimento', cantidad: 3 }], catalogo);
    expect(linea.subtotal).toBe(294_000);
  });

  it('PRODUCTO_NO_ENCONTRADO si la unidad no está en el catálogo de la tienda o no es de ese producto', () => {
    expect(codigoDe(() => armarLineas([{ productoId: 'p-huevo', unidadId: 'otra', cantidad: 1 }], catalogo))).toBe(
      'PRODUCTO_NO_ENCONTRADO',
    );
    expect(
      codigoDe(() => armarLineas([{ productoId: 'p-alimento', unidadId: 'u-huevo', cantidad: 1 }], catalogo)),
    ).toBe('PRODUCTO_NO_ENCONTRADO');
  });

  it.each([0, -3, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('CANTIDAD_INVALIDA con cantidad %s', (cantidad) => {
    expect(codigoDe(() => armarLineas([{ productoId: 'p-huevo', unidadId: 'u-huevo', cantidad }], catalogo))).toBe(
      'CANTIDAD_INVALIDA',
    );
  });
});

describe('totalesPedido', () => {
  it('total = subtotal + transporte', () => {
    const lineas = armarLineas(
      [
        { productoId: 'p-huevo', unidadId: 'u-huevo', cantidad: 10 },
        { productoId: 'p-alimento', unidadId: 'u-alimento', cantidad: 2 },
      ],
      catalogo,
    );
    expect(totalesPedido(lineas, 9_000)).toEqual({
      subtotal: 162_000 + 196_000,
      costoTransporte: 9_000,
      total: 367_000,
    });
  });

  it('un pedido sin transporte cuesta solo el subtotal', () => {
    expect(totalesPedido([{ subtotal: 100 }], 0)).toEqual({ subtotal: 100, costoTransporte: 0, total: 100 });
  });
});

describe('formatearCodigo', () => {
  it('rellena el consecutivo a 4 dígitos y crece sin tope', () => {
    expect(formatearCodigo('ZA', 2026, 11)).toBe('ZA-2026-0011');
    expect(formatearCodigo('CT', '2026', 7)).toBe('CT-2026-0007');
    expect(formatearCodigo('ZA', 2027, 12_345)).toBe('ZA-2027-12345');
  });

  it('cumple la restricción de la tabla', () => {
    expect(formatearCodigo('ZA', 2026, 1)).toMatch(/^ZA-[0-9]{4}-[0-9]{4,}$/);
    expect(formatearCodigo('CT', 2026, 1)).toMatch(/^CT-[0-9]{4}-[0-9]{4,}$/);
  });
});

describe('vigencia de la cotización', () => {
  it('dura 7 días', () => {
    expect(VIGENCIA_COTIZACION_DIAS).toBe(7);
  });
});

describe('alcanceDe', () => {
  it('admin ve todo; vendedor su tienda; comprador lo suyo; otros nada', () => {
    expect(alcanceDe({ id: 'a', roles: ['admin'] })).toEqual({ tipo: 'todos' });
    expect(alcanceDe({ id: 'v', roles: ['vendedor'], aliadoId: 't1' })).toEqual({ tipo: 'tienda', aliadoId: 't1' });
    expect(alcanceDe({ id: 'v', roles: ['vendedor'] })).toEqual({ tipo: 'ninguno' });
    expect(alcanceDe({ id: 'c', roles: ['comprador'] })).toEqual({ tipo: 'comprador', usuarioId: 'c' });
    expect(alcanceDe({ id: 'p', roles: ['profesional'] })).toEqual({ tipo: 'ninguno' });
  });
});
