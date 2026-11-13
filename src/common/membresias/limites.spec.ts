import { describe, expect, it, vi } from 'vitest';
import type { Consulta } from '../../database/consulta.js';
import { ErroresMembresia, esRolConMembresia, limitesDe, publicacionesActivas, superaLimite } from './limites.js';

/** Consulta falsa: devuelve la fila indicada y recuerda el SQL que recibió. */
const consultaCon = (fila: unknown) =>
  ({ fila: vi.fn().mockResolvedValue(fila) }) as unknown as Consulta & { fila: ReturnType<typeof vi.fn> };

describe('superaLimite', () => {
  it('sin límite (null) nunca se supera', () => {
    expect(superaLimite(10_000, null)).toBe(false);
  });

  it('agregar una publicación pasa el límite solo cuando ya se llegó a él', () => {
    expect(superaLimite(2, 3)).toBe(false);
    expect(superaLimite(3, 3)).toBe(true);
    expect(superaLimite(5, 3)).toBe(true); // bajó de plan y ya tiene de más: solo se frena lo que agrega
    expect(superaLimite(1, 3, 3)).toBe(true);
    expect(superaLimite(0, 3, 3)).toBe(false);
  });
});

describe('esRolConMembresia', () => {
  it('reconoce los cuatro roles con oferta y nada más', () => {
    for (const rol of ['vendedor', 'anfitrion', 'profesional', 'transportador'])
      expect(esRolConMembresia(rol)).toBe(true);
    for (const rol of ['comprador', 'admin', '', null, undefined, 42, 'constructor'])
      expect(esRolConMembresia(rol)).toBe(false);
  });
});

describe('limitesDe', () => {
  it('sin exigir membresía no restringe nada, aunque haya plan', async () => {
    const db = consultaCon({
      exigida: false,
      vigente: true,
      limitePublicaciones: 1,
      limiteFotos: 1,
      permiteVideo: false,
    });
    expect(await limitesDe(db, 'u1')).toEqual({
      exigida: false,
      vigente: true,
      publicaciones: null,
      fotos: null,
      video: true,
    });
  });

  it('sin membresía vigente tampoco restringe (el perfil ni siquiera se muestra)', async () => {
    const db = consultaCon({
      exigida: true,
      vigente: false,
      limitePublicaciones: null,
      limiteFotos: null,
      permiteVideo: null,
    });
    expect(await limitesDe(db, 'u1')).toEqual({
      exigida: true,
      vigente: false,
      publicaciones: null,
      fotos: null,
      video: true,
    });
  });

  it('con membresía vigente aplica los límites del plan', async () => {
    const db = consultaCon({
      exigida: true,
      vigente: true,
      limitePublicaciones: 30,
      limiteFotos: 3,
      permiteVideo: false,
    });
    expect(await limitesDe(db, 'u1')).toEqual({
      exigida: true,
      vigente: true,
      publicaciones: 30,
      fotos: 3,
      video: false,
    });
  });

  it('un plan sin límites (null) y con video no restringe', async () => {
    const db = consultaCon({
      exigida: true,
      vigente: true,
      limitePublicaciones: null,
      limiteFotos: null,
      permiteVideo: true,
    });
    expect(await limitesDe(db, 'u1')).toEqual({
      exigida: true,
      vigente: true,
      publicaciones: null,
      fotos: null,
      video: true,
    });
  });
});

describe('publicacionesActivas', () => {
  it('el transportador no publica nada (no consulta la base)', async () => {
    const db = consultaCon({ n: 99 });
    expect(await publicacionesActivas(db, 'u1', 'transportador')).toBe(0);
    expect(db.fila).not.toHaveBeenCalled();
  });

  it('cada rol cuenta lo suyo: productos, experiencias o servicios activos', async () => {
    const db = consultaCon({ n: 7 });
    expect(await publicacionesActivas(db, 'u1', 'vendedor')).toBe(7);
    expect(await publicacionesActivas(db, 'u1', 'anfitrion')).toBe(7);
    expect(await publicacionesActivas(db, 'u1', 'profesional')).toBe(7);
    const sqls = db.fila.mock.calls.map((c) => String(c[0]));
    expect(sqls[0]).toContain('FROM productos');
    expect(sqls[1]).toContain('FROM experiencias');
    expect(sqls[2]).toContain('FROM servicios');
  });
});

describe('ErroresMembresia', () => {
  it('LIMITE_MEMBRESIA (409) con el texto del contrato, en singular y plural', () => {
    const uno = ErroresMembresia.limitePublicaciones(1);
    expect(uno.getStatus()).toBe(409);
    expect(uno.getResponse()).toMatchObject({
      codigo: 'LIMITE_MEMBRESIA',
      mensaje: 'Tu membresía permite 1 publicación activa. Mejora tu nivel para publicar más.',
    });
    expect(ErroresMembresia.limitePublicaciones(30).getResponse()).toMatchObject({
      mensaje: 'Tu membresía permite 30 publicaciones activas. Mejora tu nivel para publicar más.',
    });
  });

  it('fotos y video traen el detalle por campo', () => {
    expect(ErroresMembresia.limiteFotos(3).getResponse()).toMatchObject({
      codigo: 'LIMITE_MEMBRESIA',
      detalles: { galeria: 'Máximo 3 fotos con tu membresía' },
    });
    expect(ErroresMembresia.sinVideo().getResponse()).toMatchObject({
      codigo: 'LIMITE_MEMBRESIA',
      detalles: { videoUrl: 'Tu membresía no incluye video' },
    });
  });

  it('ALIADO_SIN_MEMBRESIA (409) nombra la tienda cuando se conoce', () => {
    const e = ErroresMembresia.aliadoSinMembresia('Avícola San Isidro');
    expect(e.getStatus()).toBe(409);
    expect(e.getResponse()).toMatchObject({
      codigo: 'ALIADO_SIN_MEMBRESIA',
      mensaje: 'Avícola San Isidro no está disponible por ahora. Quita sus productos del carrito para continuar.',
    });
    expect(ErroresMembresia.aliadoSinMembresia().getResponse()).toMatchObject({ codigo: 'ALIADO_SIN_MEMBRESIA' });
  });
});
