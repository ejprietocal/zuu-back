import {
  abreviaturaDeUnidad,
  buscarCategoria,
  claveProducto,
  COLUMNAS_CSV,
  limpiarNombreSeccion,
  MAX_SECCIONES,
  mensajeLimiteImportacion,
  nombreSeccionRepetido,
  normalizar,
  planificarImportacion,
  repartirCupo,
  validarFila,
  validarNombreSeccion,
  validarOrden,
  type CategoriaImportable,
  type FilaImportacion,
} from './catalogo.js';

const CATEGORIAS: CategoriaImportable[] = [
  { id: 'c-avi', slug: 'avicultura', nombre: 'Avicultura' },
  { id: 'c-gan', slug: 'ganaderia', nombre: 'Ganadería' },
  { id: 'c-maq', slug: 'maquinaria', nombre: 'Maquinaria y equipos' },
];

const fila = (f: Partial<FilaImportacion> = {}): FilaImportacion => ({
  fila: 2,
  nombre: 'Concentrado para ponedoras fase 1',
  categoria: 'Avicultura',
  seccion: 'Concentrados',
  unidad: 'Bulto 40 kg',
  precio: 98_000,
  existencias: 40,
  marca: 'Finca',
  descripcion: 'Alimento balanceado.',
  imagen: 'https://upload.wikimedia.org/foto.jpg',
  ...f,
});

describe('secciones del catálogo', () => {
  it('limpia el nombre (recorta y colapsa espacios) y lo valida de 2 a 40 letras', () => {
    expect(limpiarNombreSeccion('  Concentrados   y  sales ')).toBe('Concentrados y sales');
    expect(validarNombreSeccion('')).toBe('Escribe el nombre de la sección.');
    expect(validarNombreSeccion('A')).toMatch(/entre 2 y 40/);
    expect(validarNombreSeccion('x'.repeat(41))).toMatch(/entre 2 y 40/);
    expect(validarNombreSeccion('Medicamentos')).toBeNull();
    expect(validarNombreSeccion('x'.repeat(40))).toBeNull();
  });

  it('el nombre no se repite sin distinguir mayúsculas ni tildes (salvo la misma sección al renombrar)', () => {
    const actuales = [
      { id: '1', nombre: 'Medicamentos' },
      { id: '2', nombre: 'Agroquímicos' },
    ];
    expect(nombreSeccionRepetido('MEDICAMENTOS', actuales)).toBe(true);
    expect(nombreSeccionRepetido('agroquimicos', actuales)).toBe(true);
    expect(nombreSeccionRepetido('Medicaméntos ', actuales)).toBe(true);
    expect(nombreSeccionRepetido('Empaques', actuales)).toBe(false);
    expect(nombreSeccionRepetido('medicamentos', actuales, '1')).toBe(false);
  });

  it('el orden nuevo debe traer todas las secciones, una vez cada una', () => {
    expect(validarOrden(['b', 'a', 'c'], ['a', 'b', 'c'])).toBeNull();
    expect(validarOrden([], [])).toBeNull();
    expect(validarOrden(['a', 'b'], ['a', 'b', 'c'])).toMatch(/todas tus secciones/);
    expect(validarOrden(['a', 'a', 'b'], ['a', 'b'])).toMatch(/una sola vez/);
    expect(validarOrden(['a', 'x', 'c'], ['a', 'b', 'c'])).not.toBeNull();
  });

  it('el máximo por tienda es 30', () => {
    expect(MAX_SECCIONES).toBe(30);
  });
});

describe('importación: filas', () => {
  it('normaliza sin tildes, en minúsculas y con espacios colapsados', () => {
    expect(normalizar('  Ganadería   Doble ')).toBe('ganaderia doble');
  });

  it('la abreviatura sale de la primera palabra de la unidad', () => {
    expect(abreviaturaDeUnidad('Bulto 40 kg')).toBe('bulto');
    expect(abreviaturaDeUnidad('Cubeta x30')).toBe('cubeta');
    expect(abreviaturaDeUnidad('Galón')).toBe('galon');
    expect(abreviaturaDeUnidad('40 kg')).toBe('kg');
    expect(abreviaturaDeUnidad('123')).toBe('');
    expect(abreviaturaDeUnidad('a'.repeat(30))).toHaveLength(20);
  });

  it('la categoría se busca por slug o por nombre, sin distinguir tildes ni mayúsculas', () => {
    expect(buscarCategoria('ganaderia', CATEGORIAS)?.id).toBe('c-gan');
    expect(buscarCategoria('GANADERÍA', CATEGORIAS)?.id).toBe('c-gan');
    expect(buscarCategoria('Maquinaria y equipos', CATEGORIAS)?.id).toBe('c-maq');
    expect(buscarCategoria('maquinaria', CATEGORIAS)?.id).toBe('c-maq');
    expect(buscarCategoria('piscicultura', CATEGORIAS)).toBeUndefined();
    expect(buscarCategoria('  ', CATEGORIAS)).toBeUndefined();
  });

  it('una fila completa queda lista para crear', () => {
    const r = validarFila(
      fila({ nombre: '  Concentrado   para ponedoras fase 1 ', seccion: ' Concentrados ' }),
      CATEGORIAS,
    );
    expect(r).toEqual({
      lista: {
        fila: 2,
        nombre: 'Concentrado para ponedoras fase 1',
        categoriaId: 'c-avi',
        seccion: 'Concentrados',
        unidad: 'Bulto 40 kg',
        abreviatura: 'bulto',
        precio: 98_000,
        existencias: 40,
        marca: 'Finca',
        descripcion: 'Alimento balanceado.',
        imagen: 'https://upload.wikimedia.org/foto.jpg',
      },
    });
  });

  it('los opcionales vacíos quedan como «sin sección», sin marca y sin foto', () => {
    const r = validarFila(fila({ seccion: '', marca: null, descripcion: undefined, imagen: '  ' }), CATEGORIAS);
    expect('lista' in r && r.lista).toMatchObject({ seccion: null, marca: '', descripcion: '', imagen: null });
  });

  it('informa cada columna con su mensaje', () => {
    const r = validarFila(
      fila({
        nombre: 'Ab',
        categoria: 'Peces',
        seccion: 'X',
        unidad: '',
        precio: 0,
        existencias: -1,
        marca: 'm'.repeat(61),
        descripcion: 'd'.repeat(501),
        imagen: 'foto.jpg',
      }),
      CATEGORIAS,
    );
    expect('errores' in r && r.errores).toEqual({
      nombre: 'Escribe el nombre del producto (mínimo 3 letras).',
      categoria: 'No existe la categoría «Peces». Usa una de estas: Avicultura, Ganadería, Maquinaria y equipos.',
      seccion: 'Usa entre 2 y 40 letras. Ejemplo: Concentrados.',
      unidad: 'Escribe la unidad de venta. Ejemplo: Bulto 40 kg.',
      precio: 'Escribe el precio en pesos enteros, mayor a cero.',
      existencias: 'Las existencias deben ser un número entero, desde 0.',
      marca: 'La marca es muy larga (máximo 60 letras).',
      descripcion: 'La descripción pasa de 500 letras.',
      imagen: 'Usa un enlace completo que empiece por http:// o https://.',
    });
  });

  it('rechaza precios con decimales, números ausentes, nombres largos y unidades sin palabra', () => {
    const errores = (f: Partial<FilaImportacion>) => {
      const r = validarFila(fila(f), CATEGORIAS);
      return 'errores' in r ? r.errores : {};
    };
    expect(errores({ precio: 1500.5 })).toHaveProperty('precio');
    expect(errores({ precio: null as unknown as number })).toHaveProperty('precio');
    expect(errores({ existencias: 2.5 })).toHaveProperty('existencias');
    expect(errores({ nombre: 'n'.repeat(81) })).toEqual({ nombre: 'El nombre es muy largo (máximo 80 letras).' });
    expect(errores({ unidad: '40' })).toEqual({
      unidad: 'La unidad debe empezar con una palabra. Ejemplo: Bulto 40 kg.',
    });
    expect(errores({ categoria: '' })).toEqual({ categoria: 'Escribe la categoría (su nombre o su código).' });
    expect(errores({ existencias: 0 })).toEqual({});
  });
});

describe('importación: el archivo completo', () => {
  const ctx = (existentes: string[] = [], secciones: string[] = ['Concentrados']) => ({
    categorias: CATEGORIAS,
    existentes: new Set(existentes),
    secciones: secciones.map((nombre) => ({ nombre })),
  });

  it('crea las secciones que no existen (una vez, con el nombre de la primera fila) y reutiliza las que sí', () => {
    const plan = planificarImportacion(
      [
        fila({ fila: 2, nombre: 'Concentrado A', seccion: 'concentrados' }),
        fila({ fila: 3, nombre: 'Vacuna Newcastle', seccion: 'Medicamentos', unidad: 'Frasco 100 ml' }),
        fila({ fila: 4, nombre: 'Vacuna Gumboro', seccion: 'MEDICAMENTOS', unidad: 'Frasco 100 ml' }),
        fila({ fila: 5, nombre: 'Bandeja x30', seccion: '' }),
      ],
      ctx(),
    );
    expect(plan.errores).toEqual([]);
    expect(plan.listas.map((l) => l.fila)).toEqual([2, 3, 4, 5]);
    expect(plan.seccionesNuevas).toEqual(['Medicamentos']);
    expect(plan.entradas).toHaveLength(4);
  });

  it('marca los repetidos en el archivo y los que ya están en el catálogo (nombre + unidad)', () => {
    const plan = planificarImportacion(
      [
        fila({ fila: 2, nombre: 'Huevo AA', unidad: 'Cubeta x30' }),
        fila({ fila: 3, nombre: 'HUEVO aa', unidad: 'cubeta de 30' }),
        fila({ fila: 4, nombre: 'Huevo AA', unidad: 'Panal x12' }),
        fila({ fila: 5, nombre: 'Concentrado lechero', unidad: 'Bulto 40 kg' }),
      ],
      ctx([claveProducto('Concentrado lechero', 'bulto')]),
    );
    expect(plan.listas.map((l) => l.fila)).toEqual([2, 4]);
    expect(plan.errores).toEqual([
      { fila: 3, nombre: 'HUEVO aa', errores: { nombre: 'Repite el producto de la fila 2.' } },
      {
        fila: 5,
        nombre: 'Concentrado lechero',
        errores: { nombre: 'Ya tienes «Concentrado lechero» (Bulto 40 kg) en tu catálogo.' },
      },
    ]);
    // Las entradas conservan el orden de las filas recibidas.
    expect(plan.entradas.map((e) => (e.lista ? e.lista.fila : e.error.fila))).toEqual([2, 3, 4, 5]);
  });

  it('no pasa del máximo de secciones: las filas que pedirían una más quedan con error', () => {
    const existentes = Array.from({ length: MAX_SECCIONES - 1 }, (_, i) => `Sección ${i + 1}`);
    const plan = planificarImportacion(
      [
        fila({ fila: 2, nombre: 'Producto uno', seccion: 'Nueva A' }),
        fila({ fila: 3, nombre: 'Producto dos', seccion: 'Nueva B' }),
        fila({ fila: 4, nombre: 'Producto tres', seccion: 'nueva a' }),
        fila({ fila: 5, nombre: 'Producto cuatro', seccion: 'Sección 3' }),
      ],
      ctx([], existentes),
    );
    expect(plan.seccionesNuevas).toEqual(['Nueva A']);
    expect(plan.listas.map((l) => l.fila)).toEqual([2, 4, 5]);
    expect(plan.errores).toEqual([
      {
        fila: 3,
        nombre: 'Producto dos',
        errores: { seccion: 'Ya tienes 30 secciones: usa una que exista o deja la sección vacía.' },
      },
    ]);
  });

  it('una fila con error no cuenta como vista: la siguiente igual sí se crea', () => {
    const plan = planificarImportacion(
      [fila({ fila: 2, nombre: 'Huevo AA', precio: 0 }), fila({ fila: 3, nombre: 'Huevo AA' })],
      ctx(),
    );
    expect(plan.listas.map((l) => l.fila)).toEqual([3]);
    expect(plan.errores.map((e) => e.fila)).toEqual([2]);
  });

  it('las columnas de la plantilla son las del contrato', () => {
    expect(COLUMNAS_CSV).toEqual([
      'nombre',
      'categoria',
      'seccion',
      'unidad',
      'precio',
      'existencias',
      'marca',
      'descripcion',
      'imagen',
    ]);
  });
});

describe('importación: límite de publicaciones del plan', () => {
  it('reparte las filas válidas entre visibles y las que no caben', () => {
    expect(repartirCupo(12, 15, 20)).toEqual({ visibles: 5, ocultas: 7 });
    expect(repartirCupo(3, 15, 20)).toEqual({ visibles: 3, ocultas: 0 });
    expect(repartirCupo(4, 22, 20)).toEqual({ visibles: 0, ocultas: 4 });
    expect(repartirCupo(500, 900, null)).toEqual({ visibles: 500, ocultas: 0 });
    expect(repartirCupo(0, 20, 20)).toEqual({ visibles: 0, ocultas: 0 });
  });

  it('explica con cifras cuántas permite el plan, cuántas hay y cuántas caben', () => {
    expect(mensajeLimiteImportacion(20, 15, 12)).toBe(
      'Tu membresía permite 20 publicaciones activas: ya tienes 15 y este archivo trae 12 productos válidos, así que solo caben 5 más. ' +
        'Importa el resto como ocultos (no cuentan para el límite) o mejora tu nivel.',
    );
    expect(mensajeLimiteImportacion(1, 0, 2)).toMatch(
      /permite 1 publicación activa: ya tienes 0 .* trae 2 productos válidos, así que solo cabe 1 más/,
    );
    expect(mensajeLimiteImportacion(5, 5, 1)).toMatch(/trae 1 producto válido, así que ya no cabe ninguno más/);
  });
});
