import {
  hayReglaActivaIgual,
  mismoObjetivo,
  normalizarRegla,
  objetivoFaltante,
  porcentajeValido,
  quedaGlobalActiva,
  type ReglaNormalizada,
} from './reglas.js';

const regla = (r: Partial<ReglaNormalizada> & Pick<ReglaNormalizada, 'alcance'>): ReglaNormalizada => ({
  aliadoId: null,
  categoriaId: null,
  tipoOperacion: null,
  porcentaje: 3,
  activo: true,
  ...r,
});

describe('porcentajeValido', () => {
  it('acepta de 0 a 100, extremos incluidos', () => {
    for (const p of [0, 0.01, 2.5, 3, 100]) expect(porcentajeValido(p)).toBe(true);
  });

  it('rechaza negativos, mayores a 100 y valores que no son un número', () => {
    for (const p of [-1, -0.01, 100.5, 101, Number.NaN, Number.POSITIVE_INFINITY])
      expect(porcentajeValido(p)).toBe(false);
  });
});

describe('objetivoFaltante', () => {
  it('cada alcance exige su objetivo', () => {
    expect(objetivoFaltante({ alcance: 'aliado', porcentaje: 2, activo: true })?.campo).toBe('aliadoId');
    expect(objetivoFaltante({ alcance: 'categoria', porcentaje: 2, activo: true })?.campo).toBe('categoriaId');
    expect(objetivoFaltante({ alcance: 'operacion', porcentaje: 2, activo: true })?.campo).toBe('tipoOperacion');
    expect(objetivoFaltante({ alcance: 'global', porcentaje: 2, activo: true })).toBeUndefined();
  });

  it('acepta el objetivo completo', () => {
    expect(objetivoFaltante({ alcance: 'aliado', aliadoId: 'a1', porcentaje: 2, activo: true })).toBeUndefined();
    expect(objetivoFaltante({ alcance: 'categoria', categoriaId: 'c1', porcentaje: 2, activo: true })).toBeUndefined();
    expect(
      objetivoFaltante({ alcance: 'operacion', tipoOperacion: 'carrito', porcentaje: 2, activo: true }),
    ).toBeUndefined();
  });

  it('los mensajes son los del mock del front', () => {
    expect(objetivoFaltante({ alcance: 'aliado', porcentaje: 2, activo: true })?.mensaje).toBe(
      'Elige el aliado al que aplica la regla.',
    );
    expect(objetivoFaltante({ alcance: 'categoria', porcentaje: 2, activo: true })?.mensaje).toBe(
      'Elige la categoría a la que aplica la regla.',
    );
    expect(objetivoFaltante({ alcance: 'operacion', porcentaje: 2, activo: true })?.mensaje).toBe(
      'Elige el tipo de operación al que aplica la regla.',
    );
  });
});

describe('normalizarRegla', () => {
  it('al cambiar de alcance deja limpio el objetivo anterior', () => {
    const r = normalizarRegla({
      alcance: 'operacion',
      aliadoId: 'a1',
      categoriaId: 'c1',
      tipoOperacion: 'carrito',
      porcentaje: 2.5,
      activo: true,
    });
    expect(r).toEqual({
      alcance: 'operacion',
      aliadoId: null,
      categoriaId: null,
      tipoOperacion: 'carrito',
      porcentaje: 2.5,
      activo: true,
    });
    expect(normalizarRegla({ alcance: 'global', aliadoId: 'a1', porcentaje: 3, activo: true })).toMatchObject({
      aliadoId: null,
      categoriaId: null,
      tipoOperacion: null,
    });
  });

  it('redondea el porcentaje a dos decimales', () => {
    expect(normalizarRegla({ alcance: 'global', porcentaje: 2.456, activo: true }).porcentaje).toBe(2.46);
    expect(normalizarRegla({ alcance: 'global', porcentaje: 3, activo: true }).porcentaje).toBe(3);
  });
});

describe('una sola regla activa por alcance y objetivo', () => {
  const global = regla({ alcance: 'global' });
  const delAliado = regla({ alcance: 'aliado', aliadoId: 'a1', porcentaje: 2.5 });
  const deCategoria = regla({ alcance: 'categoria', categoriaId: 'c1', porcentaje: 4 });
  const deOperacion = regla({ alcance: 'operacion', tipoOperacion: 'cotizacion', porcentaje: 3.5 });
  const resto = [global, delAliado, deCategoria, deOperacion];

  it('dos reglas apuntan a lo mismo si comparten alcance y objetivo', () => {
    expect(mismoObjetivo(global, regla({ alcance: 'global', porcentaje: 9 }))).toBe(true);
    expect(mismoObjetivo(delAliado, regla({ alcance: 'aliado', aliadoId: 'a1' }))).toBe(true);
    expect(mismoObjetivo(delAliado, regla({ alcance: 'aliado', aliadoId: 'a2' }))).toBe(false);
    expect(mismoObjetivo(deCategoria, regla({ alcance: 'categoria', categoriaId: 'c1' }))).toBe(true);
    expect(mismoObjetivo(deOperacion, regla({ alcance: 'operacion', tipoOperacion: 'carrito' }))).toBe(false);
    expect(mismoObjetivo(global, delAliado)).toBe(false);
  });

  it('no deja una segunda regla ACTIVA para el mismo objetivo', () => {
    expect(hayReglaActivaIgual(resto, regla({ alcance: 'aliado', aliadoId: 'a1', porcentaje: 5 }))).toBe(true);
    expect(hayReglaActivaIgual(resto, regla({ alcance: 'aliado', aliadoId: 'a2', porcentaje: 5 }))).toBe(false);
    expect(hayReglaActivaIgual(resto, regla({ alcance: 'global', porcentaje: 1 }))).toBe(true);
  });

  it('una regla inactiva sí puede existir (historial), pero no reactivarse mientras otra siga activa', () => {
    expect(hayReglaActivaIgual(resto, regla({ alcance: 'aliado', aliadoId: 'a1', porcentaje: 5, activo: false }))).toBe(
      false,
    );
    expect(hayReglaActivaIgual(resto, regla({ alcance: 'aliado', aliadoId: 'a1', porcentaje: 5, activo: true }))).toBe(
      true,
    );
    // si la otra está inactiva, no hay choque
    expect(hayReglaActivaIgual([{ ...delAliado, activo: false }], regla({ alcance: 'aliado', aliadoId: 'a1' }))).toBe(
      false,
    );
  });
});

describe('siempre una regla global activa', () => {
  const global = regla({ alcance: 'global' });
  const delAliado = regla({ alcance: 'aliado', aliadoId: 'a1' });

  it('no deja desactivar la última regla global', () => {
    expect(quedaGlobalActiva([delAliado], regla({ alcance: 'global', activo: false }))).toBe(false);
  });

  it('no deja convertir la última global en otro alcance', () => {
    expect(quedaGlobalActiva([delAliado], regla({ alcance: 'aliado', aliadoId: 'a2' }))).toBe(false);
  });

  it('desactivar una regla específica o editar la global sí es válido', () => {
    expect(quedaGlobalActiva([global], { ...delAliado, activo: false })).toBe(true);
    expect(quedaGlobalActiva([delAliado], regla({ alcance: 'global', porcentaje: 4 }))).toBe(true);
  });
});
