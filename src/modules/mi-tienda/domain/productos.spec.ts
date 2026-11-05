import {
  disponibilidadDe,
  estadoStock,
  formatCop,
  hayErroresTramos,
  limpiarProducto,
  slugDisponible,
  slugificar,
  sugerirGrupo,
  unidadPrincipal,
  validarInventario,
  validarProducto,
  validarTramos,
  type ProductoEntrada,
} from './productos.js';

describe('validarTramos (precios por volumen)', () => {
  it('acepta tramos con cantidad creciente y precio decreciente', () => {
    const e = validarTramos(16_500, [
      { cantidadMinima: 10, precio: 16_200 },
      { cantidadMinima: 50, precio: 15_800 },
      { cantidadMinima: 100, precio: 15_500 },
    ]);
    expect(hayErroresTramos(e)).toBe(false);
  });

  it('acepta tramos escritos en desorden si al ordenarlos el precio baja', () => {
    const e = validarTramos(16_500, [
      { cantidadMinima: 50, precio: 15_800 },
      { cantidadMinima: 10, precio: 16_200 },
    ]);
    expect(hayErroresTramos(e)).toBe(false);
  });

  it('exige que el primer tramo cueste menos que el precio base', () => {
    const e = validarTramos(16_500, [{ cantidadMinima: 10, precio: 16_500 }]);
    expect(e[0]?.precio).toBe('Debe ser menor que $16.500, el precio base de la unidad.');
  });

  it('exige que el precio baje al subir la cantidad', () => {
    const e = validarTramos(16_500, [
      { cantidadMinima: 10, precio: 16_200 },
      { cantidadMinima: 50, precio: 16_300 },
    ]);
    expect(e[0]).toBeNull();
    expect(e[1]?.precio).toBe('Debe ser menor que $16.200, el precio del tramo anterior.');
  });

  it('rechaza cantidades repetidas, menores a 2 o con decimales', () => {
    const e = validarTramos(1_000, [
      { cantidadMinima: 5, precio: 900 },
      { cantidadMinima: 5, precio: 800 },
      { cantidadMinima: 1, precio: 700 },
      { cantidadMinima: 2.5, precio: 600 },
    ]);
    expect(e[0]?.cantidadMinima).toBe('Ya hay un tramo con esa cantidad.');
    expect(e[1]?.cantidadMinima).toBe('Ya hay un tramo con esa cantidad.');
    expect(e[2]?.cantidadMinima).toBe('Debe ser un número entero de 2 o más.');
    expect(e[3]?.cantidadMinima).toBe('Debe ser un número entero de 2 o más.');
  });

  it('pide cantidad y precio, y no admite pesos con decimales, ceros o negativos', () => {
    const e = validarTramos(1_000, [
      { cantidadMinima: null, precio: null },
      { cantidadMinima: 10, precio: 99.5 },
      { cantidadMinima: 20, precio: -5 },
      { cantidadMinima: 30, precio: 0 },
    ]);
    expect(e[0]).toEqual({
      cantidadMinima: 'Indica desde cuántas unidades.',
      precio: 'Escribe el precio de cada unidad.',
    });
    expect(e[1]?.precio).toBe('Usa pesos enteros, mayores a cero.');
    expect(e[2]?.precio).toBe('Usa pesos enteros, mayores a cero.');
    expect(e[3]?.precio).toBe('Usa pesos enteros, mayores a cero.');
  });

  it('sin precio base solo revisa el orden entre tramos', () => {
    const e = validarTramos(null, [
      { cantidadMinima: 10, precio: 900 },
      { cantidadMinima: 20, precio: 950 },
    ]);
    expect(e[0]).toBeNull();
    expect(e[1]?.precio).toContain('$900');
  });

  it('formatea pesos como el front', () => {
    expect(formatCop(2_000_000)).toBe('$2.000.000');
    expect(formatCop(950)).toBe('$950');
  });
});

describe('sugerencias de nombre, grupo y dirección', () => {
  it('convierte textos en identificadores sin tildes', () => {
    expect(slugificar('Concentrado Ponedoras 40 kg')).toBe('concentrado-ponedoras-40-kg');
    expect(slugificar('  Alevino de tilapía (rojo) ')).toBe('alevino-de-tilapia-rojo');
  });

  it('sugiere el grupo de comparación con nombre y unidad principal', () => {
    expect(sugerirGrupo('Huevo AA', 'cubeta')).toBe('huevo-aa-cubeta');
    expect(sugerirGrupo('Urea 46 %')).toBe('urea-46');
    expect(sugerirGrupo('', 'bulto')).toBe('bulto');
  });

  it('busca el primer slug libre', () => {
    expect(slugDisponible('huevo-aa', new Set())).toBe('huevo-aa');
    expect(slugDisponible('huevo-aa', new Set(['huevo-aa']))).toBe('huevo-aa-2');
    expect(slugDisponible('huevo-aa', new Set(['huevo-aa', 'huevo-aa-2', 'huevo-aa-3']))).toBe('huevo-aa-4');
    expect(slugDisponible('', new Set(['producto']))).toBe('producto-2');
  });
});

describe('disponibilidad', () => {
  const u = (cantidad: number, umbralBajo = 10) => ({ cantidad, umbralBajo });

  it('estadoStock: agotado en 0, bajo en el umbral o menos, disponible por encima', () => {
    expect(estadoStock(u(0))).toBe('agotado');
    expect(estadoStock(u(1))).toBe('bajo');
    expect(estadoStock(u(10))).toBe('bajo');
    expect(estadoStock(u(11))).toBe('disponible');
    expect(estadoStock(u(0, 0))).toBe('agotado');
    expect(estadoStock(u(1, 0))).toBe('disponible');
  });

  it('combina el estado de las unidades', () => {
    expect(disponibilidadDe([u(50), u(40)])).toBe('disponible');
    expect(disponibilidadDe([u(50), u(8)])).toBe('bajo');
    expect(disponibilidadDe([u(50), u(0)])).toBe('bajo');
    expect(disponibilidadDe([u(0), u(0)])).toBe('agotado');
    expect(disponibilidadDe([])).toBe('agotado');
  });
});

describe('validarProducto', () => {
  const valido = (): ProductoEntrada => ({
    nombre: 'Huevo AA',
    categoriaId: 'cat-1',
    marca: 'San Isidro',
    descripcion: '',
    grupoComparacion: 'huevo-aa-cubeta',
    activo: true,
    unidades: [
      {
        nombre: 'Cubeta x30',
        abreviatura: 'cubeta',
        precio: 16_500,
        esPrincipal: true,
        preciosVolumen: [{ cantidadMinima: 10, precio: 16_200 }],
        cantidad: 100,
        umbralBajo: 20,
      },
      {
        nombre: 'Panal x12',
        abreviatura: 'panal',
        precio: 7_000,
        esPrincipal: false,
        preciosVolumen: [],
        cantidad: 0,
        umbralBajo: 5,
      },
    ],
  });

  it('acepta un producto con dos unidades y tramos', () => {
    expect(validarProducto(valido())).toEqual({});
  });

  it('pide nombre, categoría y una sola unidad principal', () => {
    const p = valido();
    p.nombre = 'Hu';
    p.categoriaId = '';
    p.unidades[1].esPrincipal = true;
    const e = validarProducto(p);
    expect(e['nombre']).toBe('Escribe el nombre del producto (mínimo 3 letras).');
    expect(e['categoriaId']).toBe('Elige una categoría.');
    expect(e['unidades']).toBe('Marca una sola unidad como principal.');
  });

  it('exige al menos una unidad', () => {
    const p = valido();
    p.unidades = [];
    expect(validarProducto(p)['unidades']).toBe('Agrega al menos una unidad de comercialización.');
  });

  it('revisa abreviaturas repetidas, precios y tramos de cada unidad', () => {
    const p = valido();
    p.unidades[1].abreviatura = 'cubeta';
    p.unidades[0].precio = 0;
    p.unidades[0].preciosVolumen = [{ cantidadMinima: 10, precio: 20_000 }];
    const e = validarProducto(p);
    expect(e['unidades.1.abreviatura']).toBe('Otra unidad ya usa esa abreviatura.');
    expect(e['unidades.0.precio']).toBeTruthy();
    expect(e['unidades.0.tramos.0.precio']).toBeUndefined(); // sin precio base válido solo se compara entre tramos
  });

  it('señala el tramo exacto que no baja el precio', () => {
    const p = valido();
    p.unidades[0].preciosVolumen = [
      { cantidadMinima: 10, precio: 16_200 },
      { cantidadMinima: 50, precio: 16_400 },
    ];
    const e = validarProducto(p);
    expect(e['unidades.0.tramos.1.precio']).toBe('Debe ser menor que $16.200, el precio del tramo anterior.');
    expect(e['unidades.0.tramos.0.precio']).toBeUndefined();
  });

  it('rechaza inventario negativo o con decimales y grupos mal escritos', () => {
    const p = valido();
    p.unidades[0].cantidad = -1;
    p.unidades[0].umbralBajo = 2.5;
    p.grupoComparacion = 'Huevo AA!';
    const e = validarProducto(p);
    expect(e['unidades.0.cantidad']).toBe('La cantidad debe ser un número entero, desde 0.');
    expect(e['unidades.0.umbralBajo']).toBe('El umbral debe ser un número entero, desde 0.');
    expect(e['grupoComparacion']).toBe('Usa solo minúsculas, números y guiones. Ejemplo: huevo-aa-cubeta.');
  });

  it('permite el grupo vacío (el sistema lo sugiere)', () => {
    const p = valido();
    p.grupoComparacion = '';
    expect(validarProducto(p)).toEqual({});
  });

  it('no admite dos unidades con el mismo id', () => {
    const p = valido();
    p.unidades[0].id = 'u1';
    p.unidades[1].id = 'u1';
    expect(validarProducto(p)['unidades.1.id']).toBe('Esa unidad está repetida.');
  });

  it('limpiarProducto recorta textos y deja la abreviatura en minúsculas antes de validar', () => {
    const p = valido();
    p.nombre = '  Huevo AA  ';
    p.marca = ' San Isidro ';
    p.unidades[0].abreviatura = ' Cubeta ';
    p.unidades[0].nombre = ' Cubeta x30 ';
    const limpio = limpiarProducto(p);
    expect(limpio.nombre).toBe('Huevo AA');
    expect(limpio.marca).toBe('San Isidro');
    expect(limpio.unidades[0].abreviatura).toBe('cubeta');
    expect(limpio.unidades[0].nombre).toBe('Cubeta x30');
    expect(validarProducto(limpio)).toEqual({});
    // y tolera marca/descripcion/grupo nulos (opcionales en el cuerpo)
    expect(
      limpiarProducto({ ...p, marca: null as unknown as string, grupoComparacion: undefined as unknown as string })
        .marca,
    ).toBe('');
  });

  it('la unidad principal es la marcada o, si no hay, la primera', () => {
    const p = valido();
    expect(unidadPrincipal(p.unidades)?.abreviatura).toBe('cubeta');
    p.unidades[0].esPrincipal = false;
    p.unidades[1].esPrincipal = true;
    expect(unidadPrincipal(p.unidades)?.abreviatura).toBe('panal');
    p.unidades[1].esPrincipal = false;
    expect(unidadPrincipal(p.unidades)?.abreviatura).toBe('cubeta');
  });
});

describe('validarInventario', () => {
  it('acepta enteros desde 0', () => {
    expect(validarInventario({ cantidad: 0 })).toEqual({});
    expect(validarInventario({ cantidad: 120, umbralBajo: 0 })).toEqual({});
  });

  it('rechaza negativos, decimales y tipos que no son número', () => {
    expect(validarInventario({ cantidad: -1 })['cantidad']).toBe('La cantidad debe ser un número entero, desde 0.');
    expect(validarInventario({ cantidad: 1.5 })['cantidad']).toBeTruthy();
    expect(validarInventario({ cantidad: '5' })['cantidad']).toBeTruthy();
    expect(validarInventario({})['cantidad']).toBeTruthy();
    expect(validarInventario({ cantidad: 1, umbralBajo: -2 })['umbralBajo']).toBe(
      'El umbral debe ser un número entero, desde 0.',
    );
  });
});
