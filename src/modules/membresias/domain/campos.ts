/** Utilidades puras para normalizar y validar campos de Membresías (sin Nest ni base de datos). */

const NUL = '\u0000';

/** Texto recortado y sin bytes NUL (PostgreSQL no los acepta). Un valor que no es texto se vuelve cadena vacía. */
export const limpiar = (valor: unknown): string => (typeof valor === 'string' ? valor.replaceAll(NUL, '').trim() : '');

export const esEnteroEnRango = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

/** `19900` → `19.900` (separador de miles de Colombia, sin depender de los datos regionales de Node). */
export const formatoCop = (n: number): string => `$${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
