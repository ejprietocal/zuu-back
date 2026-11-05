import { MENSAJE_TRANSICION, motivoValido, puedeHacer } from './aliados.js';
import { errorDeRangoMeses, esDiaValido, esMesValido, isoColombia } from './periodos.js';
import { cambiaElRol, problemaDelCambio, type UsuarioObjetivo } from './usuarios.js';

describe('periodos de administración', () => {
  it('valida meses YYYY-MM', () => {
    expect(esMesValido('2026-10')).toBe(true);
    expect(esMesValido('2026-13')).toBe(false);
    expect(esMesValido('2026-00')).toBe(false);
    expect(esMesValido('2026-1')).toBe(false);
    expect(esMesValido('26-10')).toBe(false);
  });

  it('valida días YYYY-MM-DD que existen en el calendario', () => {
    expect(esDiaValido('2026-10-31')).toBe(true);
    expect(esDiaValido('2028-02-29')).toBe(true);
    expect(esDiaValido('2026-02-29')).toBe(false);
    expect(esDiaValido('2026-04-31')).toBe(false);
    expect(esDiaValido('2026-10-00')).toBe(false);
    expect(esDiaValido('2026-10')).toBe(false);
    expect(esDiaValido('hoy')).toBe(false);
  });

  it('valida el formato y el orden del rango de meses', () => {
    expect(errorDeRangoMeses()).toBeUndefined();
    expect(errorDeRangoMeses('2026-09', '2026-10')).toBeUndefined();
    expect(errorDeRangoMeses('2026-10', '2026-10')).toBeUndefined();
    expect(errorDeRangoMeses('2026-13')).toBe('El periodo debe tener el formato AAAA-MM.');
    expect(errorDeRangoMeses(undefined, 'octubre')).toBe('El periodo debe tener el formato AAAA-MM.');
    expect(errorDeRangoMeses('2026-11', '2026-09')).toBe('El mes inicial no puede ser posterior al final.');
  });

  it('escribe los instantes con la zona de Colombia (-05:00)', () => {
    expect(isoColombia(new Date('2026-11-04T15:00:00.000Z'))).toBe('2026-11-04T10:00:00.000-05:00');
    expect(isoColombia(new Date('2026-11-05T02:30:00.000Z'))).toBe('2026-11-04T21:30:00.000-05:00');
  });
});

describe('transiciones de una tienda', () => {
  it('aprobar solo desde pendiente, suspender solo desde aprobado y reactivar solo desde suspendido', () => {
    expect(puedeHacer('aprobar', 'pendiente')).toBe(true);
    expect(puedeHacer('aprobar', 'aprobado')).toBe(false);
    expect(puedeHacer('aprobar', 'suspendido')).toBe(false);
    expect(puedeHacer('suspender', 'aprobado')).toBe(true);
    expect(puedeHacer('suspender', 'pendiente')).toBe(false);
    expect(puedeHacer('suspender', 'suspendido')).toBe(false);
    expect(puedeHacer('reactivar', 'suspendido')).toBe(true);
    expect(puedeHacer('reactivar', 'aprobado')).toBe(false);
    expect(puedeHacer('reactivar', 'pendiente')).toBe(false);
  });

  it('los mensajes de error son los del mock del front', () => {
    expect(MENSAJE_TRANSICION.aprobar).toBe('Solo se puede aprobar un aliado que está pendiente.');
    expect(MENSAJE_TRANSICION.suspender).toBe('Solo se puede suspender un aliado aprobado.');
    expect(MENSAJE_TRANSICION.reactivar).toBe('Solo se puede reactivar un aliado suspendido.');
  });

  it('el motivo de suspensión exige 5 caracteres útiles y se recorta', () => {
    expect(motivoValido('  Documentos vencidos  ')).toBe('Documentos vencidos');
    expect(motivoValido('Falla')).toBe('Falla');
    expect(motivoValido('Mal')).toBeUndefined();
    expect(motivoValido('     ab    ')).toBeUndefined();
    expect(motivoValido(undefined)).toBeUndefined();
  });
});

describe('cambios de usuario', () => {
  const admin = 'admin-1';
  const comprador: UsuarioObjetivo = { id: 'u-1', roles: ['comprador'] };
  const vendedor: UsuarioObjetivo = { id: 'u-2', roles: ['vendedor'], aliadoId: 'a-1' };
  const yo: UsuarioObjetivo = { id: admin, roles: ['admin'] };

  it('desactiva y reactiva a otro usuario', () => {
    expect(problemaDelCambio(admin, comprador, { activo: false })).toBeUndefined();
    expect(problemaDelCambio(admin, comprador, { activo: true })).toBeUndefined();
  });

  it('exige al menos un cambio y un rol que exista', () => {
    expect(problemaDelCambio(admin, comprador, {})).toBe('SIN_CAMBIOS');
    expect(problemaDelCambio(admin, comprador, { rol: 'superusuario' })).toBe('ROL_INVALIDO');
  });

  it('un administrador no puede desactivarse ni cambiarse el rol a sí mismo', () => {
    expect(problemaDelCambio(admin, yo, { activo: false })).toBe('NO_A_SI_MISMO_ACTIVO');
    expect(problemaDelCambio(admin, yo, { rol: 'comprador' })).toBe('NO_A_SI_MISMO_ROL');
    // «cambiarse» a su mismo rol no es un cambio de rol
    expect(problemaDelCambio(admin, yo, { rol: 'admin' })).toBeUndefined();
    expect(problemaDelCambio(admin, yo, { activo: true })).toBeUndefined();
  });

  it('cambia el rol de otro usuario, pero no a vendedor si no tiene tienda', () => {
    expect(problemaDelCambio(admin, comprador, { rol: 'profesional' })).toBeUndefined();
    expect(problemaDelCambio(admin, comprador, { rol: 'vendedor' })).toBe('ALIADO_REQUERIDO');
    expect(
      problemaDelCambio(admin, { id: 'u-3', roles: ['comprador'], aliadoId: 'a-9' }, { rol: 'vendedor' }),
    ).toBeUndefined();
  });

  it('detecta cuándo el cambio modifica el rol', () => {
    expect(cambiaElRol(vendedor, { rol: 'vendedor' })).toBe(false);
    expect(cambiaElRol(vendedor, { rol: 'comprador' })).toBe(true);
    expect(cambiaElRol(vendedor, { activo: false })).toBe(false);
    expect(cambiaElRol({ id: 'x', roles: ['comprador', 'vendedor'] }, { rol: 'vendedor' })).toBe(true);
  });
});
