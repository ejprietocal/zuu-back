import type { EstadoAlmacenado, EstadoMembresia } from './vocabularios.js';

/*
 * Fechas de vigencia (puras, sin Nest ni base de datos). Los días son `AAAA-MM-DD` en hora de Colombia (UTC-5, sin horario
 * de verano) y toda la aritmética se hace en UTC sobre el día calendario, así no depende de la zona del servidor.
 */

const DIA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MS_DIA = 86_400_000;

/** `AAAA-MM-DD` que existe en el calendario (rechaza `2026-02-31`). */
export function esDiaValido(dia: unknown): dia is string {
  if (typeof dia !== 'string' || !DIA.test(dia)) return false;
  const [a, m, d] = dia.split('-').map(Number);
  const fecha = new Date(Date.UTC(a, m - 1, d));
  return fecha.getUTCFullYear() === a && fecha.getUTCMonth() === m - 1 && fecha.getUTCDate() === d;
}

const aUtc = (dia: string): number => {
  const [a, m, d] = dia.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
};

const aDia = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Día calendario de hoy en Colombia. */
export const hoyEnBogota = (ahora: Date = new Date()): string => aDia(ahora.getTime() - 5 * 3_600_000);

export const sumarDias = (dia: string, dias: number): string => aDia(aUtc(dia) + dias * MS_DIA);

/** Días entre dos días calendario (`hasta − desde`; negativo si `hasta` es anterior). */
export const diasEntre = (desde: string, hasta: string): number => Math.round((aUtc(hasta) - aUtc(desde)) / MS_DIA);

/** `dia` + `meses` meses; si el mes de llegada es más corto se queda en su último día (31 ene + 1 mes = 28 feb). */
export function sumarMeses(dia: string, meses: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  const indice = m - 1 + meses;
  const anio = a + Math.floor(indice / 12);
  const mes = ((indice % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return aDia(Date.UTC(anio, mes, Math.min(d, ultimo)));
}

/**
 * Último día vigente (inclusive) de un periodo que empieza en `inicio` y dura `meses` meses: el día anterior al aniversario.
 * Ej.: inicio 5 de marzo y 1 mes vence el 4 de abril.
 */
export const venceDesde = (inicio: string, meses: number): string => sumarDias(sumarMeses(inicio, meses), -1);

/** Mes `AAAA-MM` de un día. */
export const mesDe = (dia: string): string => dia.slice(0, 7);

/** Los `n` meses que terminan en `hasta` (`AAAA-MM`), del más antiguo al más reciente. */
export function mesesHasta(hasta: string, n: number): string[] {
  const [a, m] = hasta.split('-').map(Number);
  const salida: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const indice = m - 1 - i;
    const anio = a + Math.floor(indice / 12);
    const mes = ((indice % 12) + 12) % 12;
    salida.push(`${anio}-${String(mes + 1).padStart(2, '0')}`);
  }
  return salida;
}

/** Meses `AAAA-MM` entre `desde` y `hasta`, inclusivos. Vacío si `desde > hasta`. */
export function mesesEntre(desde: string, hasta: string): string[] {
  const [a1, m1] = desde.split('-').map(Number);
  const [a2, m2] = hasta.split('-').map(Number);
  const total = (a2 - a1) * 12 + (m2 - m1) + 1;
  return total > 0 ? mesesHasta(hasta, total) : [];
}

/** El estado que ve el usuario: una `activa` que ya pasó su último día vigente es `vencida`. */
export function estadoEfectivo(estado: EstadoAlmacenado, venceEn: string | null, hoy: string): EstadoMembresia {
  return estado === 'activa' && venceEn !== null && venceEn < hoy ? 'vencida' : estado;
}

/** Días hasta el último día vigente (negativo si ya venció); `null` si la membresía no tiene o no conserva vigencia. */
export function diasRestantes(estado: EstadoMembresia, venceEn: string | null, hoy: string): number | null {
  return (estado === 'activa' || estado === 'vencida') && venceEn !== null ? diasEntre(hoy, venceEn) : null;
}

/** ¿Una activa vence dentro de `dias` días (inclusive) y todavía está vigente? */
export const venceProximamente = (venceEn: string, hoy: string, dias: number): boolean =>
  venceEn >= hoy && diasEntre(hoy, venceEn) <= dias;

/**
 * Periodo que cubre un pago de renovación. Extiende desde el mayor entre hoy y el día siguiente al último día vigente:
 * si la membresía sigue vigente empalma justo después de `venceEn`; si ya venció cuenta desde hoy.
 */
export function periodoDeRenovacion(venceEn: string, hoy: string, meses: number): { desde: string; hasta: string } {
  const desde = venceEn >= hoy ? sumarDias(venceEn, 1) : hoy;
  return { desde, hasta: venceDesde(desde, meses) };
}

/** Primer día del mes siguiente a `mes` (`AAAA-MM`): el límite exclusivo de un rango de meses. */
export const primerDiaDelMesSiguiente = (mes: string): string => sumarMeses(`${mes}-01`, 1);

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
export const esMesValido = (mes: unknown): mes is string => typeof mes === 'string' && MES.test(mes);

/** Instante en ISO 8601 con la zona de Colombia (UTC-5, sin horario de verano). */
export const isoColombia = (fecha: Date): string =>
  new Date(fecha.getTime() - 5 * 3_600_000).toISOString().replace('Z', '-05:00');

/** Los meses de un reporte no pueden pasar de este tope (cinco años). */
export const MESES_MAX_REPORTE = 60;

/**
 * Rango de meses de un reporte: por defecto los últimos 12 meses terminando en el mes actual. Devuelve el rango resuelto o un
 * mensaje de error (formato, orden o tamaño).
 */
export function resolverRangoMeses(
  desde: string | undefined,
  hasta: string | undefined,
  hoy: string,
): { desde: string; hasta: string } | { error: string } {
  if ((desde !== undefined && !esMesValido(desde)) || (hasta !== undefined && !esMesValido(hasta)))
    return { error: 'El periodo debe tener el formato AAAA-MM.' };
  const fin = hasta ?? mesDe(hoy);
  const inicio = desde ?? mesesHasta(fin, 12)[0];
  if (inicio > fin) return { error: 'El mes inicial no puede ser posterior al final.' };
  if (mesesEntre(inicio, fin).length > MESES_MAX_REPORTE)
    return { error: `El periodo no puede pasar de ${MESES_MAX_REPORTE} meses.` };
  return { desde: inicio, hasta: fin };
}
