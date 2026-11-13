import { describe, expect, it } from 'vitest';
import { formatoCop } from './campos.js';
import {
  codigoDePlan,
  mensajeDeRango,
  normalizarPlan,
  precioFueraDeRango,
  validarPlan,
  type PlanEntrada,
} from './planes.js';

const RANGO = { precioMinimo: 19_900, precioMaximo: 39_900 };

const plan = (extra: Partial<PlanEntrada> = {}): PlanEntrada => ({
  nombre: 'Visible',
  descripcion: 'Más presencia en los listados.',
  precioMensual: 29_900,
  roles: ['vendedor', 'anfitrion'],
  prioridad: 50,
  destacado: false,
  limitePublicaciones: 150,
  limiteFotos: 8,
  permiteVideo: true,
  orden: 2,
  ...extra,
});

describe('formatoCop', () => {
  it('usa el punto como separador de miles', () => {
    expect(formatoCop(19_900)).toBe('$19.900');
    expect(formatoCop(1_234_567)).toBe('$1.234.567');
    expect(formatoCop(0)).toBe('$0');
  });
});

describe('normalizarPlan', () => {
  it('recorta los textos y deja los roles sin repetir, los válidos en el orden del vocabulario y los ajenos al final', () => {
    const n = normalizarPlan(plan({ nombre: '  Visible  ', roles: ['profesional', 'vendedor', ' vendedor ', 'zzz'] }));
    expect(n.nombre).toBe('Visible');
    expect(n.roles).toEqual(['vendedor', 'profesional', 'zzz']);
  });

  it('los límites ausentes son «sin límite» y los booleanos no son verdaderos por accidente', () => {
    const n = normalizarPlan({ ...plan(), limitePublicaciones: undefined as never, limiteFotos: undefined as never, destacado: 'si' as never });
    expect(n.limitePublicaciones).toBeNull();
    expect(n.limiteFotos).toBeNull();
    expect(n.destacado).toBe(false);
  });
});

describe('precio y rango', () => {
  it('solo un entero fuera del rango cuenta como «fuera de rango»', () => {
    expect(precioFueraDeRango(19_899, RANGO)).toBe(true);
    expect(precioFueraDeRango(19_900, RANGO)).toBe(false);
    expect(precioFueraDeRango(39_900, RANGO)).toBe(false);
    expect(precioFueraDeRango(39_901, RANGO)).toBe(true);
    expect(precioFueraDeRango(25_000.5, RANGO)).toBe(false);
    expect(precioFueraDeRango('30000', RANGO)).toBe(false);
  });

  it('el mensaje nombra los dos topes en pesos', () => {
    expect(mensajeDeRango(RANGO)).toBe('El precio mensual debe estar entre $19.900 y $39.900');
  });
});

describe('validarPlan', () => {
  it('acepta un plan correcto, con y sin límites', () => {
    expect(validarPlan(normalizarPlan(plan()), RANGO)).toEqual({});
    expect(validarPlan(normalizarPlan(plan({ limitePublicaciones: null, limiteFotos: null })), RANGO)).toEqual({});
  });

  it('exige un nombre de 2 a 40 caracteres', () => {
    expect(validarPlan(normalizarPlan(plan({ nombre: 'A' })), RANGO)['nombre']).toBeDefined();
    expect(validarPlan(normalizarPlan(plan({ nombre: 'x'.repeat(41) })), RANGO)['nombre']).toBeDefined();
    expect(validarPlan(normalizarPlan(plan({ nombre: '   ' })), RANGO)['nombre']).toBeDefined();
  });

  it('el precio debe ser un entero dentro del rango vigente', () => {
    expect(validarPlan(normalizarPlan(plan({ precioMensual: 10_000 })), RANGO)['precioMensual']).toBe(mensajeDeRango(RANGO));
    expect(validarPlan(normalizarPlan(plan({ precioMensual: 50_000 })), RANGO)['precioMensual']).toBe(mensajeDeRango(RANGO));
    expect(validarPlan(normalizarPlan(plan({ precioMensual: 29_900.5 })), RANGO)['precioMensual']).toContain('entero');
    expect(validarPlan(normalizarPlan(plan({ precioMensual: 'barato' as never })), RANGO)['precioMensual']).toContain('entero');
    // Con otro rango, el mismo precio vale.
    expect(validarPlan(normalizarPlan(plan({ precioMensual: 10_000 })), { precioMinimo: 5_000, precioMaximo: 50_000 })).toEqual({});
  });

  it('exige al menos un rol y rechaza los que no existen', () => {
    expect(validarPlan(normalizarPlan(plan({ roles: [] })), RANGO)['roles']).toBeDefined();
    expect(validarPlan(normalizarPlan(plan({ roles: ['vendedor', 'comprador'] })), RANGO)['roles.1']).toBe('Rol no válido');
    expect(validarPlan(normalizarPlan(plan({ roles: ['admin'] })), RANGO)['roles.0']).toBe('Rol no válido');
  });

  it('acota prioridad, límites y orden', () => {
    const e = validarPlan(
      normalizarPlan(plan({ prioridad: 101, limitePublicaciones: 0, limiteFotos: 51, orden: -1, descripcion: 'x'.repeat(301) })),
      RANGO,
    );
    expect(Object.keys(e).sort()).toEqual(['descripcion', 'limiteFotos', 'limitePublicaciones', 'orden', 'prioridad']);
    expect(validarPlan(normalizarPlan(plan({ prioridad: 0 })), RANGO)).toEqual({});
    expect(validarPlan(normalizarPlan(plan({ prioridad: 100 })), RANGO)).toEqual({});
    expect(validarPlan(normalizarPlan(plan({ prioridad: 50.5 })), RANGO)['prioridad']).toBeDefined();
  });
});

describe('codigoDePlan', () => {
  it('genera un código kebab sin tildes y le agrega un número si ya existe', () => {
    expect(codigoDePlan('Visible', new Set())).toBe('visible');
    expect(codigoDePlan('Fundador Año 2026', new Set())).toBe('fundador-ano-2026');
    expect(codigoDePlan('Visible', new Set(['visible']))).toBe('visible-2');
    expect(codigoDePlan('Visible', new Set(['visible', 'visible-2']))).toBe('visible-3');
    expect(codigoDePlan('¡¡¡', new Set())).toBe('plan');
  });
});
