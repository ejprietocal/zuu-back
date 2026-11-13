import 'reflect-metadata';
import type { ApiError } from '../../../common/exceptions/api-error.js';
import { crearValidationPipe } from '../../../common/pipes/validacion.pipe.js';
import { CambiosPerfilDto, FiltroProfesionalesDto, RegistrarContactoDto } from './profesionales.dto.js';

const pipe = crearValidationPipe();

/** Pasa `plano` por el ValidationPipe global (el mismo de la app) y devuelve el objeto transformado o los `detalles` del 400. */
async function pasar<T extends object>(clase: new () => T, plano: object, tipo: 'body' | 'query' = 'body') {
  try {
    const valor = (await pipe.transform(plano, { type: tipo, metatype: clase })) as T;
    return { valor, detalles: undefined as Record<string, string> | undefined };
  } catch (e) {
    const cuerpo = (e as ApiError).getResponse() as { codigo: string; detalles: Record<string, string> };
    expect(cuerpo.codigo).toBe('VALIDACION_FALLIDA');
    return { valor: undefined, detalles: cuerpo.detalles };
  }
}

const valido = () => ({
  titulo: 'Zootecnista',
  especialidad: 'zootecnia',
  enfoques: ['Nutrición animal'],
  descripcion: 'Ayudo a granjas avícolas y ganaderas a bajar el costo de alimentación.',
  experienciaAnios: 9,
  municipioId: 'de8f8dcd-be59-59a6-962e-69c3004a791b',
  municipiosAtencionIds: ['de8f8dcd-be59-59a6-962e-69c3004a791b'],
  tarifaConsulta: 90000,
  telefono: '+57 315 555 0401',
  servicios: [{ nombre: 'Formulación', descripcion: '', precio: 110000, unidad: 'proyecto' }],
  disponibilidad: {
    dias: ['lun'],
    horaInicio: '08:00',
    horaFin: '17:00',
    recibeConsultas: true,
    modalidades: ['visita'],
  },
});

describe('CambiosPerfilDto', () => {
  it('acepta un cuerpo completo y conserva los anidados como instancias', async () => {
    const { valor, detalles } = await pasar(CambiosPerfilDto, valido());
    expect(detalles).toBeUndefined();
    expect(valor?.servicios[0].constructor.name).toBe('ServicioEntradaDto');
    expect(valor?.disponibilidad.constructor.name).toBe('DisponibilidadEntradaDto');
  });

  it('descarta los campos no permitidos (whitelist) y no los deja pasar al servicio', async () => {
    const { valor } = await pasar(CambiosPerfilDto, {
      ...valido(),
      verificado: true,
      activo: false,
      calificacion: 5,
      estadoFicha: 'publicada',
      usuarioId: 'otro',
      servicios: [{ ...valido().servicios[0], activo: false, profesionalId: 'otro' }],
    });
    expect(valor).not.toHaveProperty('verificado');
    expect(valor).not.toHaveProperty('activo');
    expect(valor).not.toHaveProperty('calificacion');
    expect(valor).not.toHaveProperty('estadoFicha');
    expect(valor).not.toHaveProperty('usuarioId');
    expect(valor?.servicios[0]).not.toHaveProperty('activo');
    expect(valor?.servicios[0]).not.toHaveProperty('profesionalId');
  });

  it('valida los anidados con rutas como servicios.0.precio y disponibilidad.dias', async () => {
    const { detalles } = await pasar(CambiosPerfilDto, {
      ...valido(),
      servicios: [{ ...valido().servicios[0], precio: '90000', unidad: 'semana' }],
      disponibilidad: { ...valido().disponibilidad, dias: ['lun', 'xyz'], recibeConsultas: 'si' },
    });
    expect(Object.keys(detalles ?? {}).sort()).toEqual([
      'disponibilidad.dias',
      'disponibilidad.recibeConsultas',
      'servicios.0.precio',
      'servicios.0.unidad',
    ]);
  });

  it('un arreglo dentro de servicios es error de validación, no un TypeError del servicio', async () => {
    expect((await pasar(CambiosPerfilDto, { ...valido(), servicios: [[]] })).detalles).toEqual({
      servicios: 'Debe ser un objeto',
    });
    expect((await pasar(CambiosPerfilDto, { ...valido(), servicios: [[{ nombre: 'x' }]] })).detalles).toMatchObject({
      servicios: 'Debe ser un objeto',
    });
  });

  it('sin disponibilidad es un error en disponibilidad, no un TypeError del servicio', async () => {
    const { disponibilidad: _quitada, ...sinDisponibilidad } = valido();
    expect((await pasar(CambiosPerfilDto, sinDisponibilidad)).detalles).toHaveProperty('disponibilidad');
    expect((await pasar(CambiosPerfilDto, { ...valido(), disponibilidad: 'x' })).detalles).toHaveProperty(
      'disponibilidad',
    );
  });

  it('exige la forma: especialidad del catálogo, listas y números', async () => {
    const { detalles } = await pasar(CambiosPerfilDto, {
      ...valido(),
      especialidad: 'todas',
      enfoques: 'Aves',
      municipiosAtencionIds: 'x',
      servicios: 'x',
      experienciaAnios: '9',
      tarifaConsulta: null,
    });
    expect(Object.keys(detalles ?? {}).sort()).toEqual([
      'enfoques',
      'especialidad',
      'experienciaAnios',
      'municipiosAtencionIds',
      'servicios',
      'tarifaConsulta',
    ]);
    expect(detalles?.['especialidad']).toBe('Elige una especialidad');
  });

  it('un cuerpo vacío reporta todos los campos obligatorios', async () => {
    const { detalles } = await pasar(CambiosPerfilDto, {});
    expect(Object.keys(detalles ?? {}).sort()).toEqual([
      'descripcion',
      'disponibilidad',
      'enfoques',
      'especialidad',
      'experienciaAnios',
      'municipioId',
      'municipiosAtencionIds',
      'servicios',
      'tarifaConsulta',
      'telefono',
      'titulo',
    ]);
  });

  it('pone tope a los tamaños para que el dominio no procese cuerpos enormes', async () => {
    const { detalles } = await pasar(CambiosPerfilDto, {
      ...valido(),
      titulo: 'a'.repeat(201),
      descripcion: 'a'.repeat(5001),
      servicios: Array.from({ length: 101 }, () => valido().servicios[0]),
    });
    expect(Object.keys(detalles ?? {}).sort()).toEqual(['descripcion', 'servicios', 'titulo']);
  });

  describe('foto', () => {
    it('es opcional: ausente queda `undefined` (no cambia la foto) y null o texto pasan tal cual (el dominio la valida)', async () => {
      const ausente = await pasar(CambiosPerfilDto, valido());
      expect(ausente.detalles).toBeUndefined();
      expect(ausente.valor?.foto).toBeUndefined();

      const nula = await pasar(CambiosPerfilDto, { ...valido(), foto: null });
      expect(nula.detalles).toBeUndefined();
      expect(nula.valor?.foto).toBeNull();

      const url = await pasar(CambiosPerfilDto, { ...valido(), foto: 'https://fotos.ejemplo.co/camila.jpg' });
      expect(url.detalles).toBeUndefined();
      expect(url.valor?.foto).toBe('https://fotos.ejemplo.co/camila.jpg');
    });

    it('exige texto y pone tope de tamaño, con el mensaje del contrato en detalles.foto', async () => {
      const MENSAJE = 'Debe ser un enlace http o https de hasta 500 caracteres';
      expect((await pasar(CambiosPerfilDto, { ...valido(), foto: 123 })).detalles).toEqual({ foto: MENSAJE });
      expect((await pasar(CambiosPerfilDto, { ...valido(), foto: { url: 'x' } })).detalles).toEqual({ foto: MENSAJE });
      expect((await pasar(CambiosPerfilDto, { ...valido(), foto: 'a'.repeat(2001) })).detalles).toEqual({
        foto: MENSAJE,
      });
    });
  });
});

describe('FiltroProfesionalesDto', () => {
  const filtrar = (query: object) => pasar(FiltroProfesionalesDto, query, 'query');

  it('acepta una consulta vacía y todos los filtros juntos', async () => {
    expect((await filtrar({})).detalles).toBeUndefined();
    const { valor, detalles } = await filtrar({
      especialidad: 'veterinaria',
      municipio: 'de8f8dcd-be59-59a6-962e-69c3004a791b',
      q: '  bovinos ',
    });
    expect(detalles).toBeUndefined();
    expect(valor?.q).toBe('bovinos');
  });

  it("rechaza especialidad 'todas' o desconocida y municipio que no es UUID", async () => {
    expect((await filtrar({ especialidad: 'todas' })).detalles).toEqual({ especialidad: 'Valor no permitido' });
    expect((await filtrar({ especialidad: 'brujeria' })).detalles).toEqual({ especialidad: 'Valor no permitido' });
    expect((await filtrar({ municipio: 'Rionegro' })).detalles).toEqual({ municipio: 'Identificador no válido' });
  });

  it('rechaza q de más de 80 caracteres', async () => {
    expect((await filtrar({ q: 'a'.repeat(81) })).detalles).toEqual({ q: 'Máximo 80 caracteres' });
    expect((await filtrar({ q: 'a'.repeat(80) })).detalles).toBeUndefined();
  });

  it('quita los bytes NUL de q (PostgreSQL no los admite) en vez de dejar que lleguen a la consulta', async () => {
    expect((await filtrar({ q: 'a\u0000b' })).valor?.q).toBe('ab');
    expect((await filtrar({ q: '\u0000' })).valor?.q).toBe('');
  });

  it('trata los parámetros vacíos como ausentes y descarta los desconocidos', async () => {
    const { valor, detalles } = await filtrar({ especialidad: '', municipio: '', q: '   ', page: '2', perPage: '10' });
    expect(detalles).toBeUndefined();
    expect(valor?.especialidad).toBeUndefined();
    expect(valor?.municipio).toBeUndefined();
    expect(valor?.q).toBe('');
    expect(valor).not.toHaveProperty('page');
    expect(valor).not.toHaveProperty('perPage');
  });
});

describe('RegistrarContactoDto', () => {
  it('acepta los tres canales y rechaza el resto', async () => {
    for (const canal of ['telefono', 'correo', 'whatsapp'])
      expect((await pasar(RegistrarContactoDto, { canal })).detalles).toBeUndefined();
    expect((await pasar(RegistrarContactoDto, { canal: 'sms' })).detalles).toEqual({ canal: 'Valor no permitido' });
    expect((await pasar(RegistrarContactoDto, {})).detalles).toEqual({ canal: 'Valor no permitido' });
  });
});
