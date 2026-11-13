import { normalizarExperiencia, validarExperiencia, type ExperienciaEntrada } from './experiencia.js';

const valida = (extra: Partial<ExperienciaEntrada> = {}): ExperienciaEntrada => ({
  titulo: 'Cabalgata por el cañón del río',
  categoria: 'cabalgata',
  resumen: 'Dos horas a caballo entre cafetales.',
  descripcion: 'Recorrido guiado a caballo por senderos veredales, con parada en un mirador.',
  precio: 90000,
  unidadPrecio: 'persona',
  duracionMinutos: 120,
  capacidadMaxima: 12,
  edadMinima: 8,
  dias: ['sab', 'dom'],
  horaInicio: '08:00',
  horaFin: '10:00',
  incluye: ['Guía', 'Refrigerio'],
  noIncluye: ['Transporte'],
  recomendaciones: 'Usar ropa cómoda y zapatos cerrados.',
  imagen: 'https://aurora.co/cabalgata.jpg',
  galeria: ['https://aurora.co/c1.jpg'],
  videoUrl: 'https://youtu.be/abc123',
  promocion: '2 x 1 entre semana',
  promocionHasta: '2026-12-31',
  activa: true,
  ...extra,
});

describe('normalizarExperiencia', () => {
  it('ordena los días sin repetir, recorta y vacía los opcionales como null', () => {
    const n = normalizarExperiencia(
      valida({
        titulo: '  Cabalgata  ',
        dias: ['dom', 'lun', 'dom', 'sab'],
        horaInicio: ' ',
        horaFin: '',
        imagen: '',
        videoUrl: '  ',
        incluye: [' Guía ', 'guía', ''],
        precio: null,
      }),
    );
    expect(n.titulo).toBe('Cabalgata');
    expect(n.dias).toEqual(['lun', 'sab', 'dom']);
    expect(n.horaInicio).toBeNull();
    expect(n.horaFin).toBeNull();
    expect(n.imagen).toBeNull();
    expect(n.videoUrl).toBeNull();
    expect(n.incluye).toEqual(['Guía']);
    expect(n.precio).toBeNull();
  });

  it('la fecha de la promoción solo cuenta si hay promoción', () => {
    expect(normalizarExperiencia(valida({ promocion: null, promocionHasta: '2026-12-31' })).promocionHasta).toBeNull();
    expect(normalizarExperiencia(valida({ promocion: '  ', promocionHasta: '2026-12-31' })).promocionHasta).toBeNull();
    expect(normalizarExperiencia(valida()).promocionHasta).toBe('2026-12-31');
  });

  it('un día desconocido se conserva al final para que la validación lo rechace', () => {
    const n = normalizarExperiencia(valida({ dias: ['sab', 'xyz' as never, 'lun'] }));
    expect(n.dias).toEqual(['lun', 'sab', 'xyz']);
    expect(validarExperiencia(n)['dias']).toBeDefined();
  });
});

describe('validarExperiencia', () => {
  it('una experiencia correcta no tiene errores', () => {
    expect(validarExperiencia(normalizarExperiencia(valida()))).toEqual({});
  });

  it('título de 3 a 100, categoría y unidad del vocabulario', () => {
    expect(validarExperiencia(valida({ titulo: 'ab' }))['titulo']).toMatch(/de 3 a 100/);
    expect(validarExperiencia(valida({ titulo: 't'.repeat(101) }))['titulo']).toBeDefined();
    expect(validarExperiencia(valida({ categoria: 'spa' as never }))['categoria']).toBe('Elige un tipo de experiencia');
    expect(validarExperiencia(valida({ unidadPrecio: 'hora' as never }))['unidadPrecio']).toMatch(/por persona/);
  });

  it('el precio es un entero de 0 a 50.000.000 o null (consultar)', () => {
    expect(validarExperiencia(valida({ precio: null }))['precio']).toBeUndefined();
    expect(validarExperiencia(valida({ precio: 0 }))['precio']).toBeUndefined();
    expect(validarExperiencia(valida({ precio: 50_000_000 }))['precio']).toBeUndefined();
    expect(validarExperiencia(valida({ precio: 50_000_001 }))['precio']).toBeDefined();
    expect(validarExperiencia(valida({ precio: -1 }))['precio']).toBeDefined();
    expect(validarExperiencia(valida({ precio: 90000.5 }))['precio']).toBeDefined();
  });

  it('duración 15–2880, capacidad 1–500 y edad 0–99', () => {
    expect(validarExperiencia(valida({ duracionMinutos: 14 }))['duracionMinutos']).toBeDefined();
    expect(validarExperiencia(valida({ duracionMinutos: 2881 }))['duracionMinutos']).toBeDefined();
    expect(validarExperiencia(valida({ duracionMinutos: null }))['duracionMinutos']).toBeUndefined();
    expect(validarExperiencia(valida({ capacidadMaxima: 0 }))['capacidadMaxima']).toBeDefined();
    expect(validarExperiencia(valida({ capacidadMaxima: 501 }))['capacidadMaxima']).toBeDefined();
    expect(validarExperiencia(valida({ capacidadMaxima: 1.5 }))['capacidadMaxima']).toBeDefined();
    expect(validarExperiencia(valida({ edadMinima: 100 }))['edadMinima']).toBeDefined();
    expect(validarExperiencia(valida({ edadMinima: 0 }))['edadMinima']).toBeUndefined();
  });

  it('las horas van juntas, en HH:MM y la de fin es posterior', () => {
    expect(validarExperiencia(valida({ horaInicio: '8:00' }))['horaInicio']).toBe('Usa el formato HH:MM (24 horas)');
    expect(validarExperiencia(valida({ horaFin: '24:00' }))['horaFin']).toBe('Usa el formato HH:MM (24 horas)');
    expect(validarExperiencia(valida({ horaInicio: '10:00', horaFin: '10:00' }))['horaFin']).toMatch(/posterior/);
    expect(validarExperiencia(valida({ horaInicio: '10:00', horaFin: '09:00' }))['horaFin']).toMatch(/posterior/);
    expect(validarExperiencia(valida({ horaInicio: null, horaFin: '10:00' }))['horaInicio']).toMatch(/juntas/);
    expect(validarExperiencia(valida({ horaInicio: '08:00', horaFin: null }))['horaFin']).toMatch(/juntas/);
    expect(validarExperiencia(valida({ horaInicio: null, horaFin: null }))).toEqual({});
  });

  it('incluye y noIncluye: hasta 15, de 2 a 60 caracteres cada uno', () => {
    const e = validarExperiencia(valida({ incluye: ['a', 'Guía'], noIncluye: ['x'.repeat(61)] }));
    expect(e['incluye.0']).toBe('De 2 a 60 caracteres');
    expect(e['incluye.1']).toBeUndefined();
    expect(e['noIncluye.0']).toBe('De 2 a 60 caracteres');
    expect(
      validarExperiencia(valida({ incluye: Array.from({ length: 16 }, (_, i) => `Servicio ${i}`) }))['incluye'],
    ).toBe('Máximo 15 elementos');
  });

  it('imagen, galería (hasta 8) y video (solo https)', () => {
    const e = validarExperiencia(
      valida({ imagen: 'foto', galeria: ['https://a.co/1.jpg', 'x'], videoUrl: 'http://youtu.be/a' }),
    );
    expect(e['imagen']).toBeDefined();
    expect(e['galeria.1']).toBeDefined();
    expect(e['galeria.0']).toBeUndefined();
    expect(e['videoUrl']).toBe('Escribe una dirección web que empiece por https://');
    expect(
      validarExperiencia(valida({ galeria: Array.from({ length: 9 }, (_, i) => `https://a.co/${i}.jpg`) }))['galeria'],
    ).toBe('Máximo 8 fotos');
  });

  it('promoción hasta 140 caracteres y fecha AAAA-MM-DD real', () => {
    expect(validarExperiencia(valida({ promocion: 'p'.repeat(141) }))['promocion']).toBe('Máximo 140 caracteres');
    expect(validarExperiencia(valida({ promocionHasta: '31/12/2026' }))['promocionHasta']).toBe(
      'Usa el formato AAAA-MM-DD',
    );
    expect(validarExperiencia(valida({ promocionHasta: '2026-02-30' }))['promocionHasta']).toBeDefined();
  });
});
