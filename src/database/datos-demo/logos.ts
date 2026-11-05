/**
 * Logos de los aliados nuevos como data URI SVG (`data:image/svg+xml;utf8,…`): no dependen de archivos del front.
 * Cada logo combina un color propio, un glifo y las iniciales del aliado, y pesa menos de 1 KB.
 */
import type { Glifo } from './aliados-demo.js';
import { sinTildes } from './ids.js';

const GLIFOS: Readonly<Record<Glifo, string>> = {
  egg: "<ellipse cx='32' cy='28' rx='11' ry='15' fill='#fff'/>",
  leaf: "<path d='M17 42C17 26 27 17 46 17c0 19-10 29-26 29' fill='#fff'/>",
  cow: "<rect x='21' y='17' width='22' height='22' rx='9' fill='#fff'/><path d='M19 21l-6-7M45 21l6-7' stroke='#fff' stroke-width='4' stroke-linecap='round'/>",
  fish: "<ellipse cx='29' cy='28' rx='14' ry='9' fill='#fff'/><path d='M41 28l11-9v18z' fill='#fff'/>",
  pig: "<path d='M21 21l-4-8 10 4zM43 21l4-8-10 4z' fill='#fff'/><circle cx='32' cy='28' r='13' fill='#fff'/>",
  gear: "<circle cx='32' cy='28' r='11' fill='none' stroke='#fff' stroke-width='6' stroke-dasharray='4 3'/><circle cx='32' cy='28' r='6' fill='none' stroke='#fff' stroke-width='3.5'/>",
  wheat:
    "<path d='M32 44V14' stroke='#fff' stroke-width='3'/><path d='M32 20c-7 0-8-6-8-6s7-1 8 6zM32 20c7 0 8-6 8-6s-7-1-8 6zM32 30c-7 0-8-6-8-6s7-1 8 6zM32 30c7 0 8-6 8-6s-7-1-8 6z' fill='#fff'/>",
  box: "<path d='M32 13l16 8v18l-16 8-16-8V21z' fill='#fff'/><path d='M16 21l16 8 16-8M32 29v18' stroke='%COLOR%' stroke-width='2' fill='none'/>",
  tractor:
    "<rect x='14' y='20' width='22' height='12' rx='3' fill='#fff'/><rect x='30' y='14' width='12' height='12' rx='2' fill='#fff'/><circle cx='22' cy='36' r='7' fill='#fff'/><circle cx='42' cy='38' r='5' fill='#fff'/>",
  sprout:
    "<path d='M32 46V26' stroke='#fff' stroke-width='3'/><path d='M32 28c0-8-6-12-14-12 0 8 6 12 14 12zM32 24c0-7 5-11 13-11 0 7-5 11-13 11z' fill='#fff'/>",
};

/** Paleta determinística y distinta por posición (matiz áureo, saturación y luminosidad fijas). */
export function colorDe(indice: number): string {
  const h = (indice * 137.508) % 360;
  const s = 0.55;
  const l = 0.33;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): string => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e']);

/** «Distribuciones Ubaté Ganadero» → «DU». */
export function iniciales(nombre: string): string {
  const palabras = sinTildes(nombre)
    .split(/\s+/)
    .filter((w) => w && !PALABRAS_VACIAS.has(w.toLowerCase()));
  return palabras
    .slice(0, 2)
    .map((w) => (w[0] ?? '').toUpperCase())
    .join('');
}

export function logoDataUri(nombre: string, glifo: Glifo, color: string): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='${color}'/>` +
    `${GLIFOS[glifo].replaceAll('%COLOR%', color)}` +
    `<text x='32' y='57' font-size='12' font-family='Arial,sans-serif' font-weight='700' fill='#fff' text-anchor='middle'>${iniciales(nombre)}</text></svg>`;
  // Se codifica lo mínimo necesario para que sea un data URI válido dentro de un atributo o una URL CSS.
  const codificado = svg.replaceAll('%', '%25').replaceAll('#', '%23').replaceAll('<', '%3C').replaceAll('>', '%3E');
  return `data:image/svg+xml;utf8,${codificado}`;
}
