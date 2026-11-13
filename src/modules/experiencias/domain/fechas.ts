/** Día calendario de Colombia (`AAAA-MM-DD`), la zona con la que el negocio cuenta «hoy». */
export const hoyEnBogota = (ahora: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);

/** `AAAA-MM-DD` existente en el calendario (rechaza `2026-02-30`). */
export function esFechaDia(valor: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
}

/** La promoción venció si su último día (`promocionHasta`) es anterior a hoy. Sin fecha, nunca vence. */
export const promocionVencida = (promocionHasta: string | null | undefined, hoy: string): boolean =>
  !!promocionHasta && promocionHasta < hoy;
