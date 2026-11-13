import {
  CLAVES_FALTANTES,
  completitudDe,
  detallesDeFaltantes,
  faltantesDeEstablecimiento,
  MENSAJE_FALTANTE,
  normalizarEstablecimiento,
  siguienteSlug,
  slugDeNombre,
  validarEstablecimiento,
  type DatosDeCompletitud,
  type EstablecimientoEntrada,
} from './establecimiento.js';

const MUNICIPIO = '11111111-1111-4111-8111-111111111111';

const valido = (extra: Partial<EstablecimientoEntrada> = {}): EstablecimientoEntrada => ({
  nombre: 'Finca cafetera La Aurora',
  tipo: 'finca_productiva',
  resumen: 'Café de altura con recorrido guiado.',
  descripcion: 'Una finca cafetera familiar con más de 40 años de tradición en el campo colombiano.',
  municipioId: MUNICIPIO,
  direccion: 'Vereda El Carmen, km 4',
  lat: 7.8939,
  lng: -72.5078,
  telefono: '607 555 0100',
  whatsapp: '573001234567',
  emailContacto: 'aurora@correo.co',
  sitioWeb: 'https://aurora.co',
  instagram: 'finca.aurora',
  horarioAtencion: 'Todos los días, 8:00 a. m. a 5:00 p. m.',
  servicios: ['Parqueadero', 'Baños'],
  imagen: 'https://aurora.co/portada.jpg',
  galeria: ['https://aurora.co/1.jpg'],
  condiciones: 'Precios por persona; se cancela con 24 horas de anticipación.',
  bioseguridad: 'Solo se ingresa a las zonas señalizadas, con calzado desinfectado.',
  ...extra,
});

const datos = (extra: Partial<DatosDeCompletitud> = {}): DatosDeCompletitud => ({
  tipo: 'hospedaje_rural',
  resumen: 'Cabañas entre cafetales.',
  descripcion: 'Cabañas rústicas rodeadas de cafetales, con desayuno campesino incluido para los huéspedes.',
  telefono: '607 555 0100',
  whatsapp: null,
  condiciones: 'Pago del 50 % para reservar; no hay reembolso en temporada alta.',
  bioseguridad: '',
  experienciasActivas: 2,
  ...extra,
});

describe('normalizarEstablecimiento', () => {
  it('recorta, vacía los opcionales como null, normaliza WhatsApp e Instagram y limpia listas', () => {
    const n = normalizarEstablecimiento(
      valido({
        nombre: '  Finca La Aurora  ',
        municipioId: MUNICIPIO.toUpperCase(),
        telefono: '   ',
        whatsapp: '+57 300 123 4567',
        emailContacto: '',
        sitioWeb: '',
        instagram: '@finca.aurora',
        servicios: [' Wifi ', 'wifi', ''],
        imagen: '  ',
        galeria: ['https://a.co/1.jpg', 'https://a.co/1.jpg'],
      }),
    );
    expect(n.nombre).toBe('Finca La Aurora');
    expect(n.municipioId).toBe(MUNICIPIO);
    expect(n.telefono).toBeNull();
    expect(n.whatsapp).toBe('573001234567');
    expect(n.emailContacto).toBeNull();
    expect(n.sitioWeb).toBeNull();
    expect(n.instagram).toBe('finca.aurora');
    expect(n.servicios).toEqual(['Wifi']);
    expect(n.imagen).toBeNull();
    expect(n.galeria).toEqual(['https://a.co/1.jpg']);
  });

  it('no muta la entrada', () => {
    const e = valido({ nombre: '  X  ' });
    normalizarEstablecimiento(e);
    expect(e.nombre).toBe('  X  ');
  });
});

describe('validarEstablecimiento', () => {
  it('un establecimiento correcto no tiene errores', () => {
    expect(validarEstablecimiento(normalizarEstablecimiento(valido()))).toEqual({});
  });

  it('el nombre va de 3 a 80 caracteres y el tipo debe estar en el vocabulario', () => {
    expect(validarEstablecimiento(valido({ nombre: 'ab' }))['nombre']).toMatch(/de 3 a 80/);
    expect(validarEstablecimiento(valido({ nombre: 'a'.repeat(81) }))['nombre']).toBeDefined();
    expect(validarEstablecimiento(valido({ tipo: 'hotel' as never }))['tipo']).toBe('Elige un tipo de establecimiento');
  });

  it('el municipio debe ser un UUID; el resumen, la descripción y la dirección tienen tope', () => {
    expect(validarEstablecimiento(valido({ municipioId: 'cúcuta' }))['municipioId']).toBe('Elige un municipio');
    expect(validarEstablecimiento(valido({ resumen: 'r'.repeat(161) }))['resumen']).toBe('Máximo 160 caracteres');
    expect(validarEstablecimiento(valido({ descripcion: 'd'.repeat(2001) }))['descripcion']).toBe(
      'Máximo 2000 caracteres',
    );
    expect(validarEstablecimiento(valido({ direccion: 'x'.repeat(161) }))['direccion']).toBe('Máximo 160 caracteres');
  });

  it('latitud y longitud van juntas y dentro de rango', () => {
    expect(validarEstablecimiento(valido({ lat: 7, lng: null }))['lng']).toMatch(/juntas/);
    expect(validarEstablecimiento(valido({ lat: null, lng: -72 }))['lat']).toMatch(/juntas/);
    expect(validarEstablecimiento(valido({ lat: 91, lng: 0 }))['lat']).toBe('La latitud va de -90 a 90');
    expect(validarEstablecimiento(valido({ lat: 0, lng: 181 }))['lng']).toBe('La longitud va de -180 a 180');
    expect(validarEstablecimiento(valido({ lat: null, lng: null }))).toEqual({});
  });

  it('valida teléfono, WhatsApp, correo, sitio web e Instagram cuando vienen', () => {
    const e = validarEstablecimiento(
      valido({
        telefono: 'abc',
        whatsapp: '6075550100',
        emailContacto: 'no-es-correo',
        sitioWeb: 'aurora.co',
        instagram: 'con espacio',
      }),
    );
    expect(Object.keys(e).sort()).toEqual(['emailContacto', 'instagram', 'sitioWeb', 'telefono', 'whatsapp']);
    expect(
      validarEstablecimiento(
        valido({ telefono: null, whatsapp: null, emailContacto: null, sitioWeb: null, instagram: null }),
      ),
    ).toEqual({});
  });

  it('servicios: máximo 12 y cada uno de 2 a 40 caracteres, con la posición del error', () => {
    const e = validarEstablecimiento(valido({ servicios: ['a', 'Wifi', 'x'.repeat(41)] }));
    expect(e['servicios.0']).toBe('De 2 a 40 caracteres');
    expect(e['servicios.1']).toBeUndefined();
    expect(e['servicios.2']).toBe('De 2 a 40 caracteres');
    expect(
      validarEstablecimiento(valido({ servicios: Array.from({ length: 13 }, (_, i) => `Servicio ${i}`) }))['servicios'],
    ).toBe('Máximo 12 servicios');
  });

  it('imagen y galería: URLs http(s), la galería hasta 12', () => {
    const e = validarEstablecimiento(valido({ imagen: 'foto.jpg', galeria: ['https://a.co/1.jpg', 'no-url'] }));
    expect(e['imagen']).toMatch(/dirección web/);
    expect(e['galeria.1']).toMatch(/dirección web/);
    expect(e['galeria.0']).toBeUndefined();
    expect(
      validarEstablecimiento(valido({ galeria: Array.from({ length: 13 }, (_, i) => `https://a.co/${i}.jpg`) }))[
        'galeria'
      ],
    ).toBe('Máximo 12 fotos');
  });

  it('condiciones y bioseguridad tienen tope', () => {
    expect(validarEstablecimiento(valido({ condiciones: 'c'.repeat(2001) }))['condiciones']).toBe(
      'Máximo 2000 caracteres',
    );
    expect(validarEstablecimiento(valido({ bioseguridad: 'b'.repeat(1001) }))['bioseguridad']).toBe(
      'Máximo 1000 caracteres',
    );
  });
});

describe('completitud (§3.2 del contrato)', () => {
  it('un perfil con todo está completo', () => {
    expect(completitudDe(datos())).toEqual({ completo: true, faltantes: [] });
  });

  it('informa lo que falta en el orden del contrato', () => {
    const c = completitudDe(
      datos({
        tipo: 'finca_productiva',
        resumen: '',
        descripcion: 'corta',
        telefono: null,
        whatsapp: null,
        condiciones: 'poco',
        bioseguridad: '',
        experienciasActivas: 0,
      }),
    );
    expect(c.completo).toBe(false);
    expect(c.faltantes).toEqual([
      'resumen',
      'descripcion',
      'telefono_o_whatsapp',
      'condiciones',
      'bioseguridad',
      'experiencias',
    ]);
    expect(c.faltantes).toEqual([...CLAVES_FALTANTES]);
  });

  it('la descripción necesita 40 caracteres y las condiciones 20 (contando sin espacios en los bordes)', () => {
    expect(faltantesDeEstablecimiento(datos({ descripcion: `${'a'.repeat(39)}   ` }))).toContain('descripcion');
    expect(faltantesDeEstablecimiento(datos({ descripcion: 'a'.repeat(40) }))).not.toContain('descripcion');
    expect(faltantesDeEstablecimiento(datos({ condiciones: 'a'.repeat(19) }))).toContain('condiciones');
    expect(faltantesDeEstablecimiento(datos({ condiciones: 'a'.repeat(20) }))).not.toContain('condiciones');
  });

  it('basta un teléfono o un WhatsApp', () => {
    expect(faltantesDeEstablecimiento(datos({ telefono: null, whatsapp: '573001234567' }))).toEqual([]);
    expect(faltantesDeEstablecimiento(datos({ telefono: ' ', whatsapp: null }))).toEqual(['telefono_o_whatsapp']);
  });

  it('la bioseguridad solo se exige en fincas productivas', () => {
    expect(faltantesDeEstablecimiento(datos({ tipo: 'finca_productiva', bioseguridad: '' }))).toEqual(['bioseguridad']);
    expect(faltantesDeEstablecimiento(datos({ tipo: 'finca_productiva', bioseguridad: 'Zonas señalizadas.' }))).toEqual(
      [],
    );
    expect(faltantesDeEstablecimiento(datos({ tipo: 'gastronomia_cultura', bioseguridad: '' }))).toEqual([]);
  });

  it('hace falta al menos una experiencia activa', () => {
    expect(faltantesDeEstablecimiento(datos({ experienciasActivas: 1 }))).toEqual([]);
    expect(faltantesDeEstablecimiento(datos({ experienciasActivas: 0 }))).toEqual(['experiencias']);
  });

  it('detallesDeFaltantes devuelve clave → mensaje del contrato', () => {
    expect(detallesDeFaltantes(['resumen', 'experiencias'])).toEqual({
      resumen: MENSAJE_FALTANTE.resumen,
      experiencias: MENSAJE_FALTANTE.experiencias,
    });
    expect(detallesDeFaltantes(['otra'])).toEqual({ otra: 'Falta información' });
  });
});

describe('slug (§3.7)', () => {
  it('minúsculas, sin tildes ni signos, con guiones y de hasta 60 caracteres', () => {
    expect(slugDeNombre('Finca Cafetera «La Aurora»')).toBe('finca-cafetera-la-aurora');
    expect(slugDeNombre('  Piscícola Río Bravo  ')).toBe('piscicola-rio-bravo');
    expect(slugDeNombre('!!!')).toBe('establecimiento');
    const largo = slugDeNombre(`${'palabra '.repeat(20)}`);
    expect(largo.length).toBeLessThanOrEqual(60);
    expect(largo.endsWith('-')).toBe(false);
  });

  it('si choca agrega -2, -3…', () => {
    expect(siguienteSlug('finca', new Set())).toBe('finca');
    expect(siguienteSlug('finca', new Set(['finca']))).toBe('finca-2');
    expect(siguienteSlug('finca', new Set(['finca', 'finca-2', 'finca-3']))).toBe('finca-4');
    expect(siguienteSlug('finca', new Set(['finca-2']))).toBe('finca');
  });
});
