import { normalizarSolicitudFlete, sumarDiasAFecha, validarSolicitudFlete, type SolicitudFleteCruda } from './solicitud.js';

const HOY = '2026-11-29';
const ORIGEN = 'de8f8dcd-be59-59a6-962e-69c3004a791b';
const DESTINO = '869a65af-1b8c-529b-a6cd-d47b73efd805';

const cuerpo = (cambios: SolicitudFleteCruda = {}): SolicitudFleteCruda => ({
  nombre: 'Luz Marina Gómez',
  telefono: '310 555 0142',
  origenMunicipioId: ORIGEN,
  destinoMunicipioId: DESTINO,
  fecha: '2026-12-01',
  tipoCarga: 'cosecha',
  pesoKg: 1200,
  notas: '40 canastillas de mora.',
  aceptaDatos: true,
  ...cambios,
});

const errores = (c: SolicitudFleteCruda = {}): Record<string, string> =>
  validarSolicitudFlete(normalizarSolicitudFlete(cuerpo(c)), HOY);

describe('solicitud de flete', () => {
  it('una solicitud válida no tiene errores; el peso y las notas son opcionales', () => {
    expect(errores()).toEqual({});
    expect(errores({ pesoKg: null, notas: undefined })).toEqual({});
  });

  it('normaliza: recorta, colapsa espacios del nombre, ids en minúsculas y aceptaDatos solo con true', () => {
    const s = normalizarSolicitudFlete(cuerpo({ nombre: '  Luz   Marina ', origenMunicipioId: ORIGEN.toUpperCase(), aceptaDatos: 'true' }));
    expect(s.nombre).toBe('Luz Marina');
    expect(s.origenMunicipioId).toBe(ORIGEN);
    expect(s.aceptaDatos).toBe(false);
  });

  it('exige nombre, teléfono válido, origen, destino, fecha, tipo de carga y la autorización de datos', () => {
    const e = errores({
      nombre: 'L',
      telefono: 'abc',
      origenMunicipioId: '',
      destinoMunicipioId: 'x',
      fecha: '',
      tipoCarga: 'cohetes',
      aceptaDatos: false,
    });
    expect(Object.keys(e).sort()).toEqual(
      ['aceptaDatos', 'destinoMunicipioId', 'fecha', 'nombre', 'origenMunicipioId', 'telefono', 'tipoCarga'].sort(),
    );
    expect(e['fecha']).toBe('Indica la fecha del viaje');
  });

  it('la fecha va de hoy a un año, en formato AAAA-MM-DD y existente', () => {
    expect(errores({ fecha: HOY })).toEqual({});
    expect(errores({ fecha: '2026-11-28' })['fecha']).toBe('La fecha no puede ser anterior a hoy');
    expect(errores({ fecha: '2027-11-29' })).toEqual({});
    expect(errores({ fecha: '2027-11-30' })['fecha']).toBe('Elige una fecha dentro del próximo año');
    expect(errores({ fecha: '01/12/2026' })['fecha']).toBe('Usa el formato AAAA-MM-DD');
    expect(errores({ fecha: '2026-02-30' })['fecha']).toBe('Usa el formato AAAA-MM-DD');
  });

  it('el peso es un entero de 1 a 100.000 kg y las notas tienen tope', () => {
    expect(errores({ pesoKg: 0 })).toHaveProperty('pesoKg');
    expect(errores({ pesoKg: 100_001 })).toHaveProperty('pesoKg');
    expect(errores({ pesoKg: 12.5 })).toHaveProperty('pesoKg');
    expect(errores({ notas: 'x'.repeat(1001) })).toHaveProperty('notas');
  });

  it('sumarDiasAFecha cruza meses y años', () => {
    expect(sumarDiasAFecha('2026-11-29', 3)).toBe('2026-12-02');
    expect(sumarDiasAFecha('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDiasAFecha('2027-03-01', -1)).toBe('2027-02-28');
  });
});
