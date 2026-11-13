import type {
  FilaMembresiasRolDto,
  IngresosMesDto,
  IngresosPlanDto,
  IngresosRolDto,
  SerieIngresosDto,
} from '../dto/membresias-respuestas.dto.js';
import { mesesEntre } from './vigencia.js';
import { ROLES_CON_MEMBRESIA, type RolConMembresia } from './vocabularios.js';

/*
 * Agregaciones puras del resumen y del reporte de membresías. La base entrega filas sueltas y aquí se completan los meses
 * y los roles sin movimiento, para que las series y las tablas siempre vengan completas.
 */

export interface PagoReporte {
  /** `AAAA-MM`. */
  periodo: string;
  monto: number;
  planId: string;
  planNombre: string;
  rol: RolConMembresia;
}

/** Ingresos por mes de los `meses` pedidos (sin movimiento = 0), del más antiguo al más reciente. */
export function serieDeIngresos(
  filas: readonly { periodo: string; ingresos: number }[],
  meses: readonly string[],
): SerieIngresosDto[] {
  const porMes = new Map(filas.map((f) => [f.periodo, f.ingresos]));
  return meses.map((periodo) => ({ periodo, ingresos: porMes.get(periodo) ?? 0 }));
}

/** Una fila por cada uno de los 4 roles, en el orden del vocabulario, con ceros donde no hay membresías. */
export function completarPorRol(filas: readonly { rol: string; activas: number; mrr: number }[]): FilaMembresiasRolDto[] {
  return ROLES_CON_MEMBRESIA.map((rol) => {
    const f = filas.find((x) => x.rol === rol);
    return { rol, activas: f?.activas ?? 0, mrr: f?.mrr ?? 0 };
  });
}


/** Reporte de ingresos entre dos meses inclusivos: por mes (con ceros), por plan y por rol (de mayor a menor ingreso). */
export function reporteDeIngresos(
  pagos: readonly PagoReporte[],
  desde: string,
  hasta: string,
): {
  total: number;
  pagos: number;
  porMes: IngresosMesDto[];
  porPlan: IngresosPlanDto[];
  porRol: IngresosRolDto[];
} {
  const meses = mesesEntre(desde, hasta);
  const mes = new Map<string, { ingresos: number; pagos: number }>(meses.map((m) => [m, { ingresos: 0, pagos: 0 }]));
  const plan = new Map<string, IngresosPlanDto>();
  const rol = new Map<RolConMembresia, { ingresos: number; pagos: number }>(
    ROLES_CON_MEMBRESIA.map((r) => [r, { ingresos: 0, pagos: 0 }]),
  );

  for (const p of pagos) {
    const m = mes.get(p.periodo);
    if (!m) continue;
    m.ingresos += p.monto;
    m.pagos += 1;
    const fp = plan.get(p.planId) ?? { planId: p.planId, nombre: p.planNombre, ingresos: 0, pagos: 0 };
    fp.ingresos += p.monto;
    fp.pagos += 1;
    plan.set(p.planId, fp);
    const fr = rol.get(p.rol);
    if (fr) {
      fr.ingresos += p.monto;
      fr.pagos += 1;
    }
  }

  const porMayorIngreso = <T extends { ingresos: number; pagos: number }>(a: T, b: T): number =>
    b.ingresos - a.ingresos || b.pagos - a.pagos;

  return {
    total: [...mes.values()].reduce((s, m) => s + m.ingresos, 0),
    pagos: [...mes.values()].reduce((s, m) => s + m.pagos, 0),
    porMes: meses.map((periodo) => ({ periodo, ...(mes.get(periodo) as { ingresos: number; pagos: number }) })),
    porPlan: [...plan.values()].sort(porMayorIngreso),
    porRol: ROLES_CON_MEMBRESIA.map((r) => ({ rol: r, ...(rol.get(r) as { ingresos: number; pagos: number }) })).sort(
      porMayorIngreso,
    ),
  };
}
