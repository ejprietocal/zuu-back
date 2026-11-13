import {
  conIdsDeServicio,
  estadoDeFicha,
  faltantesDeFicha,
  normalizarFicha,
  validarFicha,
  type FichaEntrada,
} from './ficha.js';

const MUNICIPIO = 'de8f8dcd-be59-59a6-962e-69c3004a791b';
const OTRO = 'db1b54bb-ca1e-50c3-b89d-453c66263249';
const SERVICIO = 'cb396148-bad2-5ae6-8b31-68af8ccc3ece';

/** Ficha mínima válida (ya normalizada). Cada prueba la modifica en un solo punto. */
const base = (): FichaEntrada => ({
  titulo: 'Zootecnista',
  especialidad: 'zootecnia',
  enfoques: ['Nutrición animal'],
  descripcion: 'Ayudo a granjas avícolas y ganaderas a bajar el costo de alimentación.',
  experienciaAnios: 9,
  municipioId: MUNICIPIO,
  municipiosAtencionIds: [MUNICIPIO],
  tarifaConsulta: 90_000,
  telefono: '+57 315 555 0401',
  servicios: [
    {
      id: SERVICIO,
      nombre: 'Formulación de raciones',
      descripcion: 'Dieta por etapa.',
      precio: 110_000,
      unidad: 'proyecto',
    },
  ],
  disponibilidad: {
    dias: ['lun', 'mar'],
    horaInicio: '08:00',
    horaFin: '17:00',
    recibeConsultas: true,
    modalidades: ['visita', 'virtual'],
  },
});

const con = (cambios: Partial<FichaEntrada>): FichaEntrada => ({ ...base(), ...cambios });
const conDisp = (d: Partial<FichaEntrada['disponibilidad']>): FichaEntrada => ({
  ...base(),
  disponibilidad: { ...base().disponibilidad, ...d },
});
const conServicio = (s: Partial<FichaEntrada['servicios'][number]>): FichaEntrada => ({
  ...base(),
  servicios: [{ ...base().servicios[0], ...s }],
});

describe('validarFicha', () => {
  it('acepta la ficha mínima válida', () => {
    expect(validarFicha(base())).toEqual({});
  });

  it('acepta los límites exactos (60, 400, 0 y 60 años, 20 municipios y servicios, 5.000.000)', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    expect(
      validarFicha(
        con({
          titulo: 'a'.repeat(60),
          descripcion: 'd'.repeat(400),
          experienciaAnios: 60,
          tarifaConsulta: 5_000_000,
          municipiosAtencionIds: ids,
          enfoques: ['ab', 'a'.repeat(40), 'c1', 'c2', 'c3', 'c4'],
          servicios: ids.map((id, i) => ({
            id,
            nombre: `Servicio ${i}`,
            descripcion: '',
            precio: 50_000_000,
            unidad: 'mes' as const,
          })),
        }),
      ),
    ).toEqual({});
  });

  // [descripción, ficha inválida, clave de detalles esperada]
  const casos: [string, FichaEntrada, string][] = [
    ['título vacío', con({ titulo: '' }), 'titulo'],
    ['título de 2 letras', con({ titulo: 'ab' }), 'titulo'],
    ['título de 61 letras', con({ titulo: 'a'.repeat(61) }), 'titulo'],
    ['especialidad fuera del catálogo', con({ especialidad: 'todas' as never }), 'especialidad'],
    ['7 enfoques', con({ enfoques: ['aa', 'bb', 'cc', 'dd', 'ee', 'ff', 'gg'] }), 'enfoques'],
    ['enfoque de 1 letra', con({ enfoques: ['a'] }), 'enfoques.0'],
    ['enfoque de 41 letras', con({ enfoques: ['ok', 'a'.repeat(41)] }), 'enfoques.1'],
    ['descripción de 19 letras', con({ descripcion: 'a'.repeat(19) }), 'descripcion'],
    ['descripción de 401 letras', con({ descripcion: 'a'.repeat(401) }), 'descripcion'],
    ['experiencia negativa', con({ experienciaAnios: -1 }), 'experienciaAnios'],
    ['experiencia de 61 años', con({ experienciaAnios: 61 }), 'experienciaAnios'],
    ['experiencia decimal', con({ experienciaAnios: 2.5 }), 'experienciaAnios'],
    ['municipio base que no es UUID', con({ municipioId: 'rionegro' }), 'municipioId'],
    [
      'municipio de atención que no es UUID',
      con({ municipiosAtencionIds: [MUNICIPIO, 'x'] }),
      'municipiosAtencionIds.1',
    ],
    [
      '21 municipios de atención',
      con({ municipiosAtencionIds: Array.from({ length: 21 }, () => OTRO) }),
      'municipiosAtencionIds',
    ],
    ['tarifa negativa', con({ tarifaConsulta: -1 }), 'tarifaConsulta'],
    ['tarifa por encima del tope', con({ tarifaConsulta: 5_000_001 }), 'tarifaConsulta'],
    ['tarifa decimal', con({ tarifaConsulta: 90_000.5 }), 'tarifaConsulta'],
    ['teléfono con letras', con({ telefono: 'abc-1234567' }), 'telefono'],
    ['teléfono de 6 dígitos', con({ telefono: '123456' }), 'telefono'],
    ['teléfono de 16 dígitos', con({ telefono: '1234567890123456' }), 'telefono'],
    [
      '21 servicios',
      con({ servicios: Array.from({ length: 21 }, () => ({ ...base().servicios[0], id: undefined })) }),
      'servicios',
    ],
    ['id de servicio mal formado', conServicio({ id: 'no-es-uuid' }), 'servicios.0.id'],
    ['nombre de servicio de 1 letra', conServicio({ nombre: 'a' }), 'servicios.0.nombre'],
    ['descripción de servicio de 161 letras', conServicio({ descripcion: 'a'.repeat(161) }), 'servicios.0.descripcion'],
    ['precio negativo', conServicio({ precio: -1 }), 'servicios.0.precio'],
    ['precio con decimales', conServicio({ precio: 100.5 }), 'servicios.0.precio'],
    ['precio por encima del tope', conServicio({ precio: 50_000_001 }), 'servicios.0.precio'],
    ['unidad desconocida', conServicio({ unidad: 'semana' as never }), 'servicios.0.unidad'],
    ['sin días', conDisp({ dias: [] }), 'disponibilidad.dias'],
    ['byte NUL en el título', con({ titulo: 'Zoo\u0000tecnista' }), 'titulo'],
    ['byte NUL en la descripción', con({ descripcion: `${base().descripcion}\u0000` }), 'descripcion'],
    ['byte NUL en un enfoque', con({ enfoques: ['Nutri\u0000ción'] }), 'enfoques.0'],
    ['byte NUL en el nombre de un servicio', conServicio({ nombre: 'Formu\u0000lación' }), 'servicios.0.nombre'],
    [
      'byte NUL en la descripción de un servicio',
      conServicio({ descripcion: 'Dieta\u0000' }),
      'servicios.0.descripcion',
    ],
    ['hora de inicio mal escrita', conDisp({ horaInicio: '8:00' }), 'disponibilidad.horaInicio'],
    ['hora de inicio 24:00', conDisp({ horaInicio: '24:00' }), 'disponibilidad.horaInicio'],
    ['hora de fin mal escrita', conDisp({ horaFin: '17:60' }), 'disponibilidad.horaFin'],
    ['hora de fin igual a la de inicio', conDisp({ horaInicio: '08:00', horaFin: '08:00' }), 'disponibilidad.horaFin'],
    ['sin modalidades', conDisp({ modalidades: [] }), 'disponibilidad.modalidades'],
  ];

  it.each(casos)('rechaza: %s', (_nombre, ficha, clave) => {
    const e = validarFicha(ficha);
    expect(Object.keys(e)).toEqual([clave]);
    expect(e[clave]).toBeTruthy();
  });

  it('un id de servicio repetido en el cuerpo es error en el segundo', () => {
    const s = base().servicios[0];
    expect(Object.keys(validarFicha(con({ servicios: [s, { ...s, nombre: 'Otro servicio' }] })))).toEqual([
      'servicios.1.id',
    ]);
  });

  it('acumula todos los errores y usa las claves del contrato', () => {
    const e = validarFicha({
      ...base(),
      titulo: '',
      servicios: [base().servicios[0], { ...base().servicios[0], id: undefined, precio: -5 }],
      disponibilidad: { ...base().disponibilidad, horaFin: '07:00' },
    });
    expect(Object.keys(e).sort()).toEqual(['disponibilidad.horaFin', 'servicios.1.precio', 'titulo']);
  });

  it('horaFin igual o anterior a horaInicio es error en disponibilidad.horaFin', () => {
    expect(validarFicha(conDisp({ horaInicio: '09:30', horaFin: '09:30' }))['disponibilidad.horaFin']).toBe(
      'Debe ser posterior a la hora de inicio',
    );
    expect(validarFicha(conDisp({ horaInicio: '09:30', horaFin: '09:29' }))).toHaveProperty(['disponibilidad.horaFin']);
    expect(validarFicha(conDisp({ horaInicio: '00:00', horaFin: '23:59' }))).toEqual({});
  });

  it('acepta los formatos de teléfono usuales', () => {
    for (const telefono of ['+57 315 555 0401', '3155550401', '(604) 555-0101', '+57 (1) 555 0101']) {
      expect(validarFicha(con({ telefono }))).toEqual({});
    }
  });

  describe('foto (enlace opcional a la foto de perfil)', () => {
    const MENSAJE = 'Debe ser un enlace http o https de hasta 500 caracteres';

    it('es opcional: ausente, null y vacía son válidas (la ficha completa no la exige)', () => {
      expect(validarFicha(base())).toEqual({});
      expect(validarFicha(con({ foto: null }))).toEqual({});
      expect(validarFicha(con({ foto: '' }))).toEqual({});
    });

    it('acepta enlaces http y https, con el límite exacto de 500 caracteres', () => {
      expect(validarFicha(con({ foto: 'https://fotos.ejemplo.co/camila.jpg' }))).toEqual({});
      expect(validarFicha(con({ foto: 'http://localhost:3000/camila.png' }))).toEqual({});
      const largo = `https://fotos.ejemplo.co/${'a'.repeat(500 - 'https://fotos.ejemplo.co/'.length)}`;
      expect(largo).toHaveLength(500);
      expect(validarFicha(con({ foto: largo }))).toEqual({});
    });

    it('rechaza lo que no es un enlace http(s), con espacios o de más de 500 caracteres (detalles.foto)', () => {
      for (const foto of [
        'camila.jpg',
        'ftp://fotos.ejemplo.co/a.jpg',
        'javascript:alert(1)',
        'data:image/png;base64,AAAA',
        'https://fotos ejemplo.co/a.jpg',
        `https://fotos.ejemplo.co/${'a'.repeat(500)}`,
      ]) {
        expect(validarFicha(con({ foto }))).toEqual({ foto: MENSAJE });
      }
    });

    it('un error de foto se acumula con los demás y no oculta otros', () => {
      expect(Object.keys(validarFicha(con({ foto: 'no-es-url', titulo: '' }))).sort()).toEqual(['foto', 'titulo']);
    });
  });
});

describe('normalizarFicha', () => {
  it('recorta, deduplica enfoques y días, ordena los días y agrega el municipio base si hay visita', () => {
    const sucia: FichaEntrada = {
      ...base(),
      titulo: '  Zootecnista  ',
      descripcion: '  Ayudo a granjas.  ',
      telefono: ' +57 315 555 0401 ',
      enfoques: [' Aves ', 'aves', '', '  ', 'Cerdos', 'AVES'],
      municipiosAtencionIds: [],
      servicios: [
        { id: `  ${SERVICIO.toUpperCase()} `, nombre: ' Visita ', descripcion: ' x ', precio: 1, unidad: 'visita' },
        { id: '', nombre: 'Sin id', descripcion: '', precio: 0, unidad: 'hora' },
      ],
      disponibilidad: {
        dias: ['vie', 'lun', 'vie', 'mar'],
        horaInicio: ' 08:00',
        horaFin: '17:00 ',
        recibeConsultas: true,
        modalidades: ['virtual', 'visita', 'virtual'],
      },
    };
    const n = normalizarFicha(sucia);
    expect(n.titulo).toBe('Zootecnista');
    expect(n.descripcion).toBe('Ayudo a granjas.');
    expect(n.telefono).toBe('+57 315 555 0401');
    expect(n.enfoques).toEqual(['Aves', 'Cerdos']);
    expect(n.disponibilidad.dias).toEqual(['lun', 'mar', 'vie']);
    expect(n.disponibilidad.modalidades).toEqual(['visita', 'virtual']);
    expect(n.disponibilidad.horaInicio).toBe('08:00');
    expect(n.disponibilidad.horaFin).toBe('17:00');
    expect(n.municipiosAtencionIds).toEqual([MUNICIPIO]);
    expect(n.servicios[0]).toEqual({ id: SERVICIO, nombre: 'Visita', descripcion: 'x', precio: 1, unidad: 'visita' });
    expect(n.servicios[1]).not.toHaveProperty('id');
    expect(sucia.titulo).toBe('  Zootecnista  '); // no muta la entrada
  });

  it('no agrega el municipio base si solo atiende virtual, ni si ya eligió municipios', () => {
    expect(
      normalizarFicha(
        con({ municipiosAtencionIds: [], disponibilidad: { ...base().disponibilidad, modalidades: ['virtual'] } }),
      ).municipiosAtencionIds,
    ).toEqual([]);
    expect(normalizarFicha(con({ municipiosAtencionIds: [OTRO] })).municipiosAtencionIds).toEqual([OTRO]);
  });

  it('quita municipios de atención repetidos (sin distinguir mayúsculas) conservando el orden', () => {
    expect(
      normalizarFicha(con({ municipiosAtencionIds: [OTRO, MUNICIPIO, OTRO.toUpperCase()] })).municipiosAtencionIds,
    ).toEqual([OTRO, MUNICIPIO]);
  });

  describe('foto', () => {
    it('ausente sigue ausente (no cambia la que ya tiene); no aparece la clave', () => {
      expect(normalizarFicha(base())).not.toHaveProperty('foto');
    });

    it('recorta, quita bytes NUL y convierte vacía o null en null (la quita)', () => {
      expect(normalizarFicha(con({ foto: '  https://fotos.ejemplo.co/a.jpg  ' })).foto).toBe(
        'https://fotos.ejemplo.co/a.jpg',
      );
      expect(normalizarFicha(con({ foto: 'https://fotos.ejemplo.co/\u0000a.jpg' })).foto).toBe(
        'https://fotos.ejemplo.co/a.jpg',
      );
      expect(normalizarFicha(con({ foto: '   ' })).foto).toBeNull();
      expect(normalizarFicha(con({ foto: '' })).foto).toBeNull();
      expect(normalizarFicha(con({ foto: null })).foto).toBeNull();
    });
  });
});

describe('conIdsDeServicio', () => {
  it('conserva el id del cliente y genera uno nuevo solo cuando falta', () => {
    let n = 0;
    const r = conIdsDeServicio(
      [
        { id: SERVICIO, nombre: 'A', descripcion: '', precio: 0, unidad: 'hora' },
        { nombre: 'B', descripcion: '', precio: 0, unidad: 'hora' },
      ],
      () => `generado-${++n}`,
    );
    expect(r.map((s) => s.id)).toEqual([SERVICIO, 'generado-1']);
  });
});

describe('faltantesDeFicha (única definición de «completa», invariante I2)', () => {
  const completa = {
    titulo: 'Zootecnista',
    especialidad: 'zootecnia' as string | null,
    descripcion: 'Texto',
    telefono: '+57 315 555 0401',
    dias: ['lun'],
    modalidades: ['visita'],
    horaInicio: '08:00',
    horaFin: '17:00',
  };

  it('de una ficha vacía lista título, especialidad, descripción, teléfono y días', () => {
    const vacia = { ...completa, titulo: '', especialidad: null, descripcion: '', telefono: '', dias: [] };
    expect(Object.keys(faltantesDeFicha(vacia)).sort()).toEqual([
      'descripcion',
      'disponibilidad.dias',
      'especialidad',
      'telefono',
      'titulo',
    ]);
  });

  it('una ficha completa no tiene faltantes', () => {
    expect(faltantesDeFicha(completa)).toEqual({});
  });

  it('cada condición suelta se reporta con su clave', () => {
    expect(Object.keys(faltantesDeFicha({ ...completa, modalidades: [] }))).toEqual(['disponibilidad.modalidades']);
    expect(Object.keys(faltantesDeFicha({ ...completa, horaFin: '08:00' }))).toEqual(['disponibilidad.horaFin']);
    expect(Object.keys(faltantesDeFicha({ ...completa, titulo: '   ' }))).toEqual(['titulo']);
  });
});

describe('estadoDeFicha', () => {
  const combinaciones: [boolean, boolean, boolean, string][] = [
    // activo, verificado, fichaCompleta → estado
    [true, false, false, 'incompleta'],
    [true, false, true, 'en_revision'],
    [true, true, true, 'publicada'],
    [true, true, false, 'publicada'], // imposible por el trigger, pero la función es total
    [false, false, false, 'desactivada'],
    [false, false, true, 'desactivada'],
    [false, true, true, 'desactivada'],
    [false, true, false, 'desactivada'],
  ];

  it.each(combinaciones)(
    'activo=%s verificado=%s fichaCompleta=%s → %s',
    (activo, verificado, fichaCompleta, estado) => {
      expect(estadoDeFicha({ activo, verificado, fichaCompleta })).toBe(estado);
    },
  );
});
