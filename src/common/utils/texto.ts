const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esUuid = (valor: string): boolean => UUID.test(valor);

/** Escapa `%`, `_` y `\` para usar texto del usuario dentro de un `LIKE`/`ILIKE`. */
export const escaparLike = (valor: string): string => valor.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Convierte un nombre en slug URL: «Avícola San Isidro» → «avicola-san-isidro». */
export const slugificar = (valor: string): string =>
  valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

/** Quita las claves con valor `null`/`undefined` (los campos opcionales del modelo del front simplemente no viajan). */
export function sinNulos<T extends object>(objeto: T): T {
  return Object.fromEntries(Object.entries(objeto).filter(([, v]) => v !== null && v !== undefined)) as T;
}
