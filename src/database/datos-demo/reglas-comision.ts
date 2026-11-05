/**
 * Resolución del porcentaje de comisión: la regla más específica entre las activas
 * (aliado → categoría → tipo de operación → global). Espejo de `zuu-front/src/app/core/utils/comisiones.ts`
 * y de `src/modules/comisiones/domain/comisiones.ts`.
 */
import type { ComisionConfigJson } from './tipos.js';

export interface ContextoComision {
  aliadoId: string;
  categoriaId: string;
  origen: string;
}

export function resolverPorcentaje(configs: readonly ComisionConfigJson[], ctx: ContextoComision): number {
  const activas = configs.filter((c) => c.activo);
  const regla =
    activas.find((c) => c.alcance === 'aliado' && c.aliadoId === ctx.aliadoId) ??
    activas.find((c) => c.alcance === 'categoria' && c.categoriaId === ctx.categoriaId) ??
    activas.find((c) => c.alcance === 'operacion' && c.tipoOperacion === ctx.origen) ??
    activas.find((c) => c.alcance === 'global');
  return regla?.porcentaje ?? 0;
}

/** Ejemplo del plan: venta $2.000.000 al 3 % → comisión $60.000, neto del aliado $1.940.000. */
export function calcularComision(base: number, porcentaje: number): { valor: number; netoAliado: number } {
  const valor = Math.round((base * porcentaje) / 100);
  return { valor, netoAliado: base - valor };
}
