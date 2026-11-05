import {
  limpiarPerfil,
  LOGO_MAX_CARACTERES,
  validarCobertura,
  validarLogo,
  validarPerfil,
  type PerfilEntrada,
} from './perfil.js';

describe('validarPerfil', () => {
  const base = (): PerfilEntrada => ({
    nombre: 'Avícola San Isidro',
    logo: '/logos/san-isidro.svg',
    descripcion: 'Granja avícola del Oriente antioqueño.',
    direccion: 'Vereda Chachafruto',
    telefono: '+57 604 555 0101',
    horario: 'Lun–Sáb 6:00 a. m. – 5:00 p. m.',
    metodosPago: ['transferencia'],
    categoriaIds: ['cat-1'],
    cobertura: [{ municipioId: 'm1', costoEnvio: 15_000, diasEntrega: 1 }],
  });

  it('acepta un perfil completo', () => {
    expect(validarPerfil(base())).toEqual({});
  });

  it('pide lo esencial y revisa la cobertura', () => {
    const e = validarPerfil({
      ...base(),
      nombre: 'A',
      telefono: 'abc',
      metodosPago: [],
      categoriaIds: [],
      cobertura: [
        { municipioId: 'm1', costoEnvio: -1, diasEntrega: 0 },
        { municipioId: 'm1', costoEnvio: 1000, diasEntrega: 40 },
      ],
    });
    expect(Object.keys(e)).toEqual(
      expect.arrayContaining([
        'nombre',
        'telefono',
        'metodosPago',
        'categoriaIds',
        'cobertura.0.costoEnvio',
        'cobertura.0.diasEntrega',
        'cobertura.1',
        'cobertura.1.diasEntrega',
      ]),
    );
  });

  it('exige descripción, dirección y horario, y al menos un municipio de cobertura', () => {
    const e = validarPerfil({ ...base(), descripcion: 'corta', direccion: '', horario: '', cobertura: [] });
    expect(e['descripcion']).toBe('Cuéntales a los compradores quién eres, en al menos 10 letras.');
    expect(e['direccion']).toBe('Escribe la dirección de tu punto de despacho.');
    expect(e['horario']).toBe('Indica tu horario de atención.');
    expect(e['cobertura']).toBe('Agrega al menos un municipio donde entregas.');
  });

  it('limpiarPerfil recorta textos y quita formas de pago y categorías repetidas', () => {
    const limpio = limpiarPerfil({
      ...base(),
      nombre: '  Avícola San Isidro ',
      telefono: ' +57 604 555 0101 ',
      metodosPago: ['transferencia', 'efectivo', 'transferencia'],
      categoriaIds: ['a', 'a', 'b'],
    });
    expect(limpio.nombre).toBe('Avícola San Isidro');
    expect(limpio.telefono).toBe('+57 604 555 0101');
    expect(limpio.metodosPago).toEqual(['transferencia', 'efectivo']);
    expect(limpio.categoriaIds).toEqual(['a', 'b']);
    expect(validarPerfil(limpio)).toEqual({});
  });
});

describe('validarCobertura', () => {
  it('acepta municipios distintos con envío en pesos enteros y de 1 a 30 días', () => {
    expect(
      validarCobertura([
        { municipioId: 'a', costoEnvio: 0, diasEntrega: 1 },
        { municipioId: 'b', costoEnvio: 85_000, diasEntrega: 30 },
      ]),
    ).toEqual({});
  });

  it('señala repetidos, envíos vacíos o negativos y días fuera de rango', () => {
    const e = validarCobertura([
      { municipioId: 'a', costoEnvio: null, diasEntrega: null },
      { municipioId: 'a', costoEnvio: -5, diasEntrega: 31 },
      { municipioId: 'c', costoEnvio: 1_000.5, diasEntrega: 0 },
    ]);
    expect(Object.keys(e).sort()).toEqual([
      'cobertura.0.costoEnvio',
      'cobertura.0.diasEntrega',
      'cobertura.1',
      'cobertura.1.costoEnvio',
      'cobertura.1.diasEntrega',
      'cobertura.2.costoEnvio',
      'cobertura.2.diasEntrega',
    ]);
  });
});

describe('validarLogo', () => {
  it('acepta una ruta del sitio, una URL http(s) y una data URL de imagen', () => {
    expect(validarLogo('/logos/aliado-nuevo.svg')).toBeUndefined();
    expect(validarLogo('https://cdn.ejemplo.test/logo.png')).toBeUndefined();
    expect(validarLogo('data:image/png;base64,iVBORw0KGgo=')).toBeUndefined();
    expect(validarLogo('data:image/webp;base64,UklGRg==')).toBeUndefined();
    expect(validarLogo('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBeUndefined();
  });

  it('rechaza vacíos, otros esquemas, tipos que no son imagen y rutas con ..', () => {
    expect(validarLogo('   ')).toBeTruthy();
    expect(validarLogo('javascript:alert(1)')).toBeTruthy();
    expect(validarLogo('data:text/html;base64,PGgxPg==')).toBeTruthy();
    expect(validarLogo('data:application/pdf;base64,JVBERi0=')).toBeTruthy();
    expect(validarLogo('/logos/../secreto.svg')).toBeTruthy();
    expect(validarLogo('logo.png')).toBeTruthy();
  });

  it('rechaza un logo demasiado pesado', () => {
    const grande = `data:image/png;base64,${'A'.repeat(LOGO_MAX_CARACTERES)}`;
    expect(validarLogo(grande)).toContain('demasiado pesado');
  });
});
