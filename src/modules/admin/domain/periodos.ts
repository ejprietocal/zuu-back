/** Validación de los periodos y días que recibe la administración (reportes y bitácora). */

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const DIA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const esMesValido = (mes: string): boolean => MES.test(mes);

/** `YYYY-MM-DD` que existe en el calendario (rechaza `2026-02-31`). */
export function esDiaValido(dia: string): boolean {
  if (!DIA.test(dia)) return false;
  const [a, m, d] = dia.split('-').map(Number);
  const fecha = new Date(Date.UTC(a, m - 1, d));
  return fecha.getUTCFullYear() === a && fecha.getUTCMonth() === m - 1 && fecha.getUTCDate() === d;
}

/** Mensaje de error si el rango de meses no es válido (formato `AAAA-MM` y mes inicial no posterior al final). */
export function errorDeRangoMeses(desde?: string, hasta?: string): string | undefined {
  if ((desde && !esMesValido(desde)) || (hasta && !esMesValido(hasta)))
    return 'El periodo debe tener el formato AAAA-MM.';
  if (desde && hasta && desde > hasta) return 'El mes inicial no puede ser posterior al final.';
  return undefined;
}

/** Instante en ISO 8601 con la zona de Colombia (UTC-5, sin horario de verano): `2026-11-04T15:00:00.000Z` → `2026-11-04T10:00:00.000-05:00`. */
export function isoColombia(fecha: Date): string {
  return new Date(fecha.getTime() - 5 * 3_600_000).toISOString().replace('Z', '-05:00');
}
