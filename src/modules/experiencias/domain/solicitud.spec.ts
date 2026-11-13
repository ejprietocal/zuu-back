import { normalizarSolicitud, validarSolicitud, type SolicitudEntrada } from './solicitud.js';

const HOY = '2026-11-12';

const valida = (extra: Partial<SolicitudEntrada> = {}): SolicitudEntrada => ({
  nombre: 'Marcela Quintero',
  telefono: '300 123 4567',
  email: 'marcela@correo.co',
  fechaTentativa: '2026-12-20',
  numPersonas: 4,
  mensaje: '¿Tienen disponibilidad para el puente festivo?',
  experienciaId: null,
  aceptaDatos: true,
  ...extra,
});

describe('normalizarSolicitud', () => {
  it('recorta, vacía los opcionales como null y pone el id de la experiencia en minúsculas', () => {
    const n = normalizarSolicitud(
      valida({
        nombre: '  Marcela  ',
        email: ' ',
        fechaTentativa: '',
        mensaje: '  hola ',
        experienciaId: ' ABCDEF12-0000-4000-8000-000000000001 ',
      }),
    );
    expect(n.nombre).toBe('Marcela');
    expect(n.email).toBeNull();
    expect(n.fechaTentativa).toBeNull();
    expect(n.mensaje).toBe('hola');
    expect(n.experienciaId).toBe('abcdef12-0000-4000-8000-000000000001');
  });

  it('el consentimiento solo vale si es exactamente true', () => {
    expect(normalizarSolicitud(valida({ aceptaDatos: 'true' as never })).aceptaDatos).toBe(false);
    expect(normalizarSolicitud(valida({ aceptaDatos: true })).aceptaDatos).toBe(true);
  });
});

describe('validarSolicitud', () => {
  it('una solicitud correcta no tiene errores', () => {
    expect(validarSolicitud(normalizarSolicitud(valida()), HOY)).toEqual({});
  });

  it('el correo, la fecha y el mensaje son opcionales (el mensaje puede ir vacío)', () => {
    expect(validarSolicitud(valida({ email: null, fechaTentativa: null, mensaje: '' }), HOY)).toEqual({});
  });

  it('nombre de 2 a 80 y teléfono válido', () => {
    expect(validarSolicitud(valida({ nombre: 'A' }), HOY)['nombre']).toMatch(/de 2 a 80/);
    expect(validarSolicitud(valida({ telefono: 'abc' }), HOY)['telefono']).toMatch(/teléfono válido/);
  });

  it('la fecha tentativa existe y no es anterior a hoy (hoy sí vale)', () => {
    expect(validarSolicitud(valida({ fechaTentativa: HOY }), HOY)).toEqual({});
    expect(validarSolicitud(valida({ fechaTentativa: '2026-11-11' }), HOY)['fechaTentativa']).toBe(
      'La fecha no puede ser anterior a hoy',
    );
    expect(validarSolicitud(valida({ fechaTentativa: '2026-02-30' }), HOY)['fechaTentativa']).toBe(
      'Usa el formato AAAA-MM-DD',
    );
    expect(validarSolicitud(valida({ fechaTentativa: '20/12/2026' }), HOY)['fechaTentativa']).toBe(
      'Usa el formato AAAA-MM-DD',
    );
  });

  it('personas entre 1 y 500 (enteras) y mensaje hasta 1000', () => {
    expect(validarSolicitud(valida({ numPersonas: 0 }), HOY)['numPersonas']).toBeDefined();
    expect(validarSolicitud(valida({ numPersonas: 501 }), HOY)['numPersonas']).toBeDefined();
    expect(validarSolicitud(valida({ numPersonas: 2.5 }), HOY)['numPersonas']).toBeDefined();
    expect(validarSolicitud(valida({ numPersonas: 500 }), HOY)['numPersonas']).toBeUndefined();
    expect(validarSolicitud(valida({ mensaje: 'm'.repeat(1001) }), HOY)['mensaje']).toBe('Máximo 1000 caracteres');
  });

  it('sin consentimiento de datos no hay solicitud', () => {
    expect(validarSolicitud(valida({ aceptaDatos: false }), HOY)['aceptaDatos']).toMatch(/autorizar/);
  });

  it('correo mal escrito', () => {
    expect(validarSolicitud(valida({ email: 'marcela@' }), HOY)['email']).toBe('Escribe un correo válido');
  });
});
