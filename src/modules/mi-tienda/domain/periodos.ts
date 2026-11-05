/**
 * Periodos del panel del vendedor. Todo se mide por día calendario en hora de Colombia (`YYYY-MM-DD`).
 * Espejo de `zuu-front/src/app/features/vendedor/utils/periodos.ts`.
 */

export const PERIODOS_PANEL = ['7d', '30d', 'mes'] as const;
/** Últimos 7 días, últimos 30 días o el mes en curso (hora de Colombia). */
export type PeriodoPanel = (typeof PERIODOS_PANEL)[number];

export const ZONA_COLOMBIA = 'America/Bogota';

const formatoDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_COLOMBIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Día calendario (hora de Colombia) de un instante: `2026-10-11T19:00:00Z` → `2026-10-11`. */
export const diaColombia = (fecha: Date | string): string =>
  formatoDia.format(typeof fecha === 'string' ? new Date(fecha) : fecha);

const aUtc = (dia: string): number => {
  const [a, m, d] = dia.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
};

/** Suma (o resta) días a un `YYYY-MM-DD`. */
export function sumarDias(dia: string, n: number): string {
  return new Date(aUtc(dia) + n * 86_400_000).toISOString().slice(0, 10);
}

export interface RangoPeriodo {
  /** `YYYY-MM-DD`, incluido. */
  desde: string;
  /** `YYYY-MM-DD`, incluido. */
  hasta: string;
  dias: number;
}

/** Rango del periodo que termina hoy. `mes` va desde el día 1 del mes en curso. */
export function rangoDe(periodo: PeriodoPanel, ahora: Date): RangoPeriodo {
  const hoy = diaColombia(ahora);
  const desde =
    periodo === '7d' ? sumarDias(hoy, -6) : periodo === '30d' ? sumarDias(hoy, -29) : `${hoy.slice(0, 7)}-01`;
  return { desde, hasta: hoy, dias: (aUtc(hoy) - aUtc(desde)) / 86_400_000 + 1 };
}

/** Periodo inmediatamente anterior y de la misma duración (para calcular la variación). */
export function rangoAnterior(rango: RangoPeriodo): RangoPeriodo {
  const hasta = sumarDias(rango.desde, -1);
  return { desde: sumarDias(hasta, -(rango.dias - 1)), hasta, dias: rango.dias };
}

/** Cada día del rango, en orden. */
export function diasDelRango(rango: Pick<RangoPeriodo, 'desde' | 'hasta'>): string[] {
  const dias: string[] = [];
  for (let d = rango.desde; d <= rango.hasta; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

export const enRango = (dia: string, rango: Pick<RangoPeriodo, 'desde' | 'hasta'>): boolean =>
  dia >= rango.desde && dia <= rango.hasta;
