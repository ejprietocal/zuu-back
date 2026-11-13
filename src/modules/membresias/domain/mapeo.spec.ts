import { describe, expect, it } from 'vitest';
import { aMembresia, aMembresiaAdmin, aPago, aPlan, aPlanAdmin, type FilaMembresia, type FilaMembresiaAdmin } from './mapeo.js';

const HOY = '2026-11-12';

const fila = (extra: Partial<FilaMembresia> = {}): FilaMembresia => ({
  id: 'm1',
  usuarioId: 'u1',
  planId: 'p1',
  estado: 'activa',
  mensajeSolicitud: 'Quiero Premium',
  precioMensual: 39_900,
  solicitadaEn: '2026-10-01T10:00:00.000-05:00',
  inicioEn: '2026-10-05',
  venceEn: '2026-11-04',
  aprobadaEn: '2026-10-05T09:00:00.000-05:00',
  motivo: null,
  notaAdmin: '',
  planCodigo: 'premium',
  planNombre: 'Premium',
  planDescripcion: 'Máxima exposición',
  planPrecioMensual: 39_900,
  planRoles: ['transportador', 'vendedor', 'ajeno'],
  planPrioridad: 90,
  planDestacado: true,
  planLimitePublicaciones: null,
  planLimiteFotos: 12,
  planPermiteVideo: true,
  planOrden: 3,
  ...extra,
});

const filaAdmin = (extra: Partial<FilaMembresiaAdmin> = {}): FilaMembresiaAdmin => ({
  ...fila(),
  usuarioNombre: 'Ricardo Salazar',
  usuarioEmail: 'ricardo@san-isidro.demo.zuagroo.test',
  usuarioRol: 'vendedor',
  entidad: 'Avícola San Isidro',
  ...extra,
});

describe('aPlan', () => {
  it('deja solo los roles que el contrato reconoce, en el orden del vocabulario', () => {
    const p = aPlan({
      id: 'p1',
      codigo: 'premium',
      nombre: 'Premium',
      descripcion: '',
      precioMensual: 39_900,
      roles: ['transportador', 'vendedor', 'ajeno'],
      prioridad: 90,
      destacado: true,
      limitePublicaciones: null,
      limiteFotos: 12,
      permiteVideo: true,
      orden: 3,
    });
    expect(p.roles).toEqual(['vendedor', 'transportador']);
    expect(p.limitePublicaciones).toBeNull();
  });

  it('el plan del admin suma estado, vigentes y fecha de creación', () => {
    const p = aPlanAdmin({
      id: 'p1',
      codigo: 'x',
      nombre: 'X',
      descripcion: '',
      precioMensual: 19_900,
      roles: ['vendedor'],
      prioridad: 0,
      destacado: false,
      limitePublicaciones: 30,
      limiteFotos: 3,
      permiteVideo: false,
      orden: 0,
      activo: false,
      membresiasActivas: 4,
      creadoEn: '2026-01-01T00:00:00.000-05:00',
    });
    expect(p).toMatchObject({ activo: false, membresiasActivas: 4, creadoEn: '2026-01-01T00:00:00.000-05:00' });
  });
});

describe('aMembresia', () => {
  it('una activa que ya pasó su vigencia sale vencida, con días restantes negativos', () => {
    const m = aMembresia(fila(), HOY);
    expect(m.estado).toBe('vencida');
    expect(m.diasRestantes).toBe(-8);
    expect(m.plan.roles).toEqual(['vendedor', 'transportador']);
    expect(m.precioMensual).toBe(39_900);
  });

  it('una activa vigente cuenta los días que le quedan', () => {
    const m = aMembresia(fila({ venceEn: '2026-11-20' }), HOY);
    expect(m.estado).toBe('activa');
    expect(m.diasRestantes).toBe(8);
  });

  it('una solicitud no tiene precio, vigencia ni días', () => {
    const m = aMembresia(fila({ estado: 'solicitada', precioMensual: null, inicioEn: null, venceEn: null, aprobadaEn: null }), HOY);
    expect(m).toMatchObject({
      estado: 'solicitada',
      precioMensual: null,
      inicioEn: null,
      venceEn: null,
      diasRestantes: null,
      aprobadaEn: null,
    });
  });

  it('conserva el motivo de un rechazo', () => {
    const m = aMembresia(fila({ estado: 'rechazada', motivo: 'No cumple los requisitos', venceEn: null }), HOY);
    expect(m.motivo).toBe('No cumple los requisitos');
  });
});

describe('aMembresiaAdmin', () => {
  it('suma usuario, entidad y nota', () => {
    const m = aMembresiaAdmin(filaAdmin({ notaAdmin: 'Fundador' }), HOY);
    expect(m.usuario).toEqual({ id: 'u1', nombre: 'Ricardo Salazar', email: 'ricardo@san-isidro.demo.zuagroo.test', rol: 'vendedor' });
    expect(m.entidad).toBe('Avícola San Isidro');
    expect(m.notaAdmin).toBe('Fundador');
  });

  it('si el usuario ya no tiene un rol con oferta, muestra el primero que incluye su plan', () => {
    expect(aMembresiaAdmin(filaAdmin({ usuarioRol: null }), HOY).usuario.rol).toBe('vendedor');
    expect(aMembresiaAdmin(filaAdmin({ usuarioRol: 'comprador' }), HOY).usuario.rol).toBe('vendedor');
  });

  it('un usuario sin negocio tiene entidad nula', () => {
    expect(aMembresiaAdmin(filaAdmin({ entidad: null }), HOY).entidad).toBeNull();
  });
});

describe('aPago', () => {
  const base = {
    id: 'g1',
    membresiaId: 'm1',
    monto: 0,
    meses: 6,
    metodo: 'cortesia' as const,
    referencia: '',
    pagadoEn: '2026-10-05',
    periodoDesde: '2026-10-05',
    periodoHasta: '2027-04-04',
    registradoPor: null,
    creadoEn: '2026-10-05T09:00:00.000-05:00',
  };

  it('el nombre de quien lo registró es vacío si esa cuenta ya no existe', () => {
    expect(aPago(base).registradoPor).toBe('');
    expect(aPago({ ...base, registradoPorNombre: 'Marcela Quintero' }).registradoPor).toBe('Marcela Quintero');
  });
});
