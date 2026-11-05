import type { AlcanceComision, OrigenPedido } from '../../../common/types/dominio.js';

/** Regla de comisión tal como se guarda en `comision_config`. */
export interface ReglaComision {
  alcance: AlcanceComision;
  aliadoId?: string | null;
  categoriaId?: string | null;
  tipoOperacion?: OrigenPedido | null;
  /** `3` = 3 %. */
  porcentaje: number;
  activo: boolean;
}

export interface ContextoComision {
  aliadoId: string;
  categoriaId: string;
  origen: OrigenPedido;
}

/**
 * Porcentaje de comisión aplicable. Gana la regla ACTIVA más específica:
 * aliado → categoría → tipo de operación → global. Sin ninguna regla, 0.
 * Espejo de `zuu-front/src/app/core/utils/comisiones.ts`.
 */
export function resolverPorcentaje(reglas: readonly ReglaComision[], ctx: ContextoComision): number {
  const activas = reglas.filter((r) => r.activo);
  const regla =
    activas.find((r) => r.alcance === 'aliado' && r.aliadoId === ctx.aliadoId) ??
    activas.find((r) => r.alcance === 'categoria' && r.categoriaId === ctx.categoriaId) ??
    activas.find((r) => r.alcance === 'operacion' && r.tipoOperacion === ctx.origen) ??
    activas.find((r) => r.alcance === 'global');
  return regla?.porcentaje ?? 0;
}

/** Ejemplo del plan: venta $2.000.000 al 3 % → comisión $60.000, neto del aliado $1.940.000. */
export function calcularComision(base: number, porcentaje: number): { valor: number; netoAliado: number } {
  const valor = Math.round((base * porcentaje) / 100);
  return { valor, netoAliado: base - valor };
}
