import type { AlcanceComision, OrigenPedido } from '../../../common/types/dominio.js';

/**
 * Reglas de la configuración de comisiones (`comision_config`), lógica pura. Espejo de `AdminMock.guardarRegla` del front:
 *  - el porcentaje va de 0 a 100;
 *  - cada alcance exige su objetivo (aliado, categoría o tipo de operación) y no admite los de los otros alcances;
 *  - hay una sola regla ACTIVA por alcance y objetivo;
 *  - siempre debe quedar una regla global activa (es la que se aplica cuando no hay una más específica).
 */

export interface ReglaEntrada {
  id?: string;
  alcance: AlcanceComision;
  aliadoId?: string | null;
  categoriaId?: string | null;
  tipoOperacion?: OrigenPedido | null;
  porcentaje: number;
  activo: boolean;
}

/** Regla ya normalizada: solo conserva el objetivo que corresponde a su alcance. */
export interface ReglaNormalizada {
  alcance: AlcanceComision;
  aliadoId: string | null;
  categoriaId: string | null;
  tipoOperacion: OrigenPedido | null;
  porcentaje: number;
  activo: boolean;
}

/** Regla tal como está guardada (para comparar con la nueva). */
export interface ReglaExistente extends ReglaNormalizada {
  id: string;
}

export const porcentajeValido = (porcentaje: number): boolean =>
  Number.isFinite(porcentaje) && porcentaje >= 0 && porcentaje <= 100;

/** Campo del objetivo que falta según el alcance (`undefined` = completo). */
export function objetivoFaltante(r: ReglaEntrada): { campo: string; mensaje: string } | undefined {
  if (r.alcance === 'aliado' && !r.aliadoId)
    return { campo: 'aliadoId', mensaje: 'Elige el aliado al que aplica la regla.' };
  if (r.alcance === 'categoria' && !r.categoriaId) {
    return { campo: 'categoriaId', mensaje: 'Elige la categoría a la que aplica la regla.' };
  }
  if (r.alcance === 'operacion' && !r.tipoOperacion) {
    return { campo: 'tipoOperacion', mensaje: 'Elige el tipo de operación al que aplica la regla.' };
  }
  return undefined;
}

/** Deja solo el objetivo del alcance (al cambiar de alcance no queda el objetivo anterior) y redondea el porcentaje a 2 decimales. */
export function normalizarRegla(r: ReglaEntrada): ReglaNormalizada {
  return {
    alcance: r.alcance,
    aliadoId: r.alcance === 'aliado' ? (r.aliadoId ?? null) : null,
    categoriaId: r.alcance === 'categoria' ? (r.categoriaId ?? null) : null,
    tipoOperacion: r.alcance === 'operacion' ? (r.tipoOperacion ?? null) : null,
    porcentaje: Math.round(r.porcentaje * 100) / 100,
    activo: r.activo,
  };
}

/** Dos reglas apuntan a lo mismo si comparten alcance y objetivo (la global no tiene objetivo). */
export function mismoObjetivo(a: ReglaNormalizada, b: ReglaNormalizada): boolean {
  if (a.alcance !== b.alcance) return false;
  if (a.alcance === 'aliado') return a.aliadoId === b.aliadoId;
  if (a.alcance === 'categoria') return a.categoriaId === b.categoriaId;
  if (a.alcance === 'operacion') return a.tipoOperacion === b.tipoOperacion;
  return true;
}

/** ¿Ya hay otra regla ACTIVA para el mismo alcance y objetivo? (`resto` = las demás reglas, sin la que se guarda). */
export const hayReglaActivaIgual = (resto: readonly ReglaNormalizada[], nueva: ReglaNormalizada): boolean =>
  nueva.activo && resto.some((r) => r.activo && mismoObjetivo(r, nueva));

/** ¿Después de guardar `nueva` sigue habiendo una regla global activa? */
export const quedaGlobalActiva = (resto: readonly ReglaNormalizada[], nueva: ReglaNormalizada): boolean =>
  [...resto, nueva].some((r) => r.activo && r.alcance === 'global');
