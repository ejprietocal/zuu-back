import { escaparLike } from './texto.js';

/**
 * Búsqueda de texto del catálogo (listado de productos, facetas y sugerencias del buscador). El front tiene la misma
 * regla en `core/utils/busqueda.ts` para que el modo simulado encuentre lo mismo que la API.
 *
 * - Cada palabra debe aparecer, en cualquier orden: «concentrado cerdo» encuentra «Concentrado cerdo levante».
 * - Sin tildes ni mayúsculas (la base compara con `unaccent(lower(…))`).
 * - Plurales sencillos: «huevos» busca «huevo», «redes» busca «red» y «maíces» busca «maiz».
 * - Se ignoran las palabras vacías («de», «para», «con»…), salvo que sean lo único que se escribió.
 */
const PALABRAS_VACIAS = new Set([
  'a', 'al', 'con', 'de', 'del', 'el', 'en', 'la', 'las', 'lo', 'los', 'o', 'para', 'por', 'sin', 'un', 'una', 'unas', 'unos', 'y',
]);
const MAX_TERMINOS = 8;
const SEPARADORES = /[\s,;:()¿?¡!"'“”«»]+/;

/** Lleva una palabra en plural a una forma que la encuentre en singular (siempre más corta o igual: amplía, no restringe). */
export function singular(palabra: string): string {
  if (palabra.length >= 5 && palabra.endsWith('ces')) return `${palabra.slice(0, -3)}z`;
  if (palabra.length >= 5 && /[rlndj]es$/.test(palabra)) return palabra.slice(0, -2);
  if (palabra.length >= 4 && palabra.endsWith('s') && !palabra.endsWith('ss')) return palabra.slice(0, -1);
  return palabra;
}

/** Minúsculas y sin tildes. */
export const sinTildes = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Términos que deben aparecer todos (vacío si no se escribió nada útil). */
export function terminosDeBusqueda(q: string | undefined | null): string[] {
  const palabras = sinTildes(q ?? '')
    .trim()
    .split(SEPARADORES)
    .filter(Boolean);
  const utiles = palabras.filter((p) => !PALABRAS_VACIAS.has(p));
  return [...new Set((utiles.length ? utiles : palabras).map(singular))].slice(0, MAX_TERMINOS);
}

/**
 * Condición SQL «la expresión contiene cada término». `expresion` debe estar ya en minúsculas y sin tildes
 * (`unaccent(lower(…))`). `p` agrega un parámetro y devuelve su marcador (`$3`). Devuelve también los marcadores, para
 * reutilizarlos en el `ORDER BY` de la misma consulta sin agregar parámetros nuevos.
 */
export function condicionTerminos(
  expresion: string,
  terminos: readonly string[],
  p: (valor: unknown) => string,
): { sql: string; marcadores: string[] } {
  const marcadores = terminos.map((t) => p(escaparLike(t)));
  return { sql: contieneTodos(expresion, marcadores), marcadores };
}

/** `expresion` contiene todos los términos de `marcadores` (parámetros ya escapados para LIKE). */
export const contieneTodos = (expresion: string, marcadores: readonly string[]): string =>
  marcadores.map((m) => `${expresion} LIKE '%' || ${m} || '%' ESCAPE '\\'`).join(' AND ');

/** `expresion` empieza por el término de `marcador`. */
export const empiezaPor = (expresion: string, marcador: string): string => `${expresion} LIKE ${marcador} || '%' ESCAPE '\\'`;
