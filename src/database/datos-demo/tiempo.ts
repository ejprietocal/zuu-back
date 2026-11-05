/**
 * Fechas en hora de Colombia (UTC-5, sin horario de verano). Se trabaja con «milisegundos locales»: el valor que
 * tendría un `Date` en UTC si el reloj de pared fuera el de Bogotá. `iso()` los escribe con el desfase `-05:00`.
 */
export const MIN = 60_000;
export const HORA = 60 * MIN;
export const DIA = 24 * HORA;

/** '2026-10-08 09:15' → ms locales. */
export function ms(texto: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?$/.exec(texto);
  if (!m) throw new Error(`Fecha inválida: ${texto}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
}

/** ms locales → '2026-10-08T09:15:00-05:00'. */
export function iso(local: number): string {
  return `${new Date(local).toISOString().slice(0, 19)}-05:00`;
}

/** ms locales → 'YYYY-MM' (periodo de liquidación). */
export const periodoDe = (local: number): string => new Date(local).toISOString().slice(0, 7);

/** ISO con desfase → ms locales (inversa de `iso`). */
export function desdeIso(texto: string): number {
  return ms(texto.slice(0, 16).replace('T', ' '));
}

/** «Hoy» del juego de datos: 4 de noviembre de 2026, 8:00 a. m. */
export const AHORA = ms('2026-11-04 08:00');

/** Primer instante del mes siguiente al periodo 'YYYY-MM'. */
export function inicioMesSiguiente(periodo: string): number {
  const [a, m] = periodo.split('-').map(Number) as [number, number];
  return Date.UTC(a, m, 1, 0, 0);
}

/** Desplaza `local` a horario laboral (6:00–19:00); si cae fuera, pasa al siguiente amanecer. */
export function enHorario(local: number, minuto = 0): number {
  const d = new Date(local);
  const h = d.getUTCHours();
  if (h >= 6 && h < 19) return local;
  const dia = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return (h < 6 ? dia : dia + DIA) + 6 * HORA + minuto * MIN;
}
