import { slugificar } from '../../../common/utils/texto.js';

/**
 * Reglas de los productos del vendedor. Son las mismas que aplica el formulario del front
 * (`zuu-front/.../vendedor/utils/productos.ts`): el servidor repite la validación y devuelve `campo → mensaje`
 * (`unidades.0.precio`, `unidades.1.tramos.0.cantidadMinima`…) con los mismos textos.
 */

const esEntero = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

/** `16500` → `$16.500` (pesos colombianos, sin decimales). */
export function formatCop(n: number): string {
  return `$${String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

// ───────────── precios por volumen ─────────────

export interface TramoEntrada {
  cantidadMinima: number | null;
  precio: number | null;
}

export interface ErrorTramo {
  cantidadMinima?: string;
  precio?: string;
}

/**
 * Valida los precios por volumen de una unidad. Devuelve un arreglo del mismo largo que `tramos` (`null` = sin error).
 * Reglas:
 *  - «desde» es un número entero de 2 o más (la unidad suelta ya tiene el precio base) y no se repite;
 *  - el precio es un entero en pesos mayor a cero;
 *  - al aumentar la cantidad el precio debe bajar: cada tramo cuesta menos que el anterior (el primero, menos que el
 *    precio base). Los tramos pueden venir en cualquier orden: el orden de precios se revisa por cantidad creciente.
 */
export function validarTramos(precioBase: number | null, tramos: readonly TramoEntrada[]): (ErrorTramo | null)[] {
  const errores: ErrorTramo[] = tramos.map(() => ({}));

  tramos.forEach((t, i) => {
    const e = errores[i];
    if (t.cantidadMinima === null || Number.isNaN(t.cantidadMinima))
      e.cantidadMinima = 'Indica desde cuántas unidades.';
    else if (!esEntero(t.cantidadMinima) || t.cantidadMinima < 2)
      e.cantidadMinima = 'Debe ser un número entero de 2 o más.';
    else if (tramos.some((o, j) => j !== i && o.cantidadMinima === t.cantidadMinima))
      e.cantidadMinima = 'Ya hay un tramo con esa cantidad.';

    if (t.precio === null || Number.isNaN(t.precio)) e.precio = 'Escribe el precio de cada unidad.';
    else if (!esEntero(t.precio) || t.precio <= 0) e.precio = 'Usa pesos enteros, mayores a cero.';
  });

  // Orden de precios: solo entre tramos cuya cantidad y precio ya son válidos.
  const ordenados = tramos
    .map((t, i) => ({ i, cantidad: t.cantidadMinima, precio: t.precio }))
    .filter((x) => x.cantidad !== null && x.precio !== null && !errores[x.i].cantidadMinima && !errores[x.i].precio)
    .sort((a, b) => a.cantidad! - b.cantidad!);
  let anterior = precioBase !== null && precioBase > 0 ? precioBase : null;
  let esBase = true;
  for (const x of ordenados) {
    if (anterior !== null && x.precio! >= anterior) {
      errores[x.i].precio = `Debe ser menor que ${formatCop(anterior)}, ${
        esBase ? 'el precio base de la unidad' : 'el precio del tramo anterior'
      }.`;
    }
    anterior = x.precio;
    esBase = false;
  }

  return errores.map((e) => (e.cantidadMinima || e.precio ? e : null));
}

export const hayErroresTramos = (errores: readonly (ErrorTramo | null)[]): boolean => errores.some((e) => e !== null);

// ───────────── nombres, grupo y slug ─────────────

export { slugificar };

/** Grupo del comparador sugerido: nombre + unidad principal, como `huevo-aa-cubeta`. */
export function sugerirGrupo(nombre: string, abreviaturaPrincipal?: string): string {
  return [slugificar(nombre), slugificar(abreviaturaPrincipal ?? '')].filter(Boolean).join('-');
}

/** Slug libre a partir de uno base: `huevo-aa`, `huevo-aa-2`, `huevo-aa-3`… */
export function slugDisponible(base: string, ocupados: ReadonlySet<string>): string {
  const raiz = base || 'producto';
  if (!ocupados.has(raiz)) return raiz;
  for (let n = 2; ; n++) if (!ocupados.has(`${raiz}-${n}`)) return `${raiz}-${n}`;
}

// ───────────── inventario y disponibilidad ─────────────

export type EstadoStock = 'agotado' | 'bajo' | 'disponible';
export type DisponibilidadProducto = 'disponible' | 'bajo' | 'agotado';

export const estadoStock = (inv: { cantidad: number; umbralBajo: number }): EstadoStock => {
  if (inv.cantidad <= 0) return 'agotado';
  return inv.cantidad <= inv.umbralBajo ? 'bajo' : 'disponible';
};

/**
 * Disponibilidad de un producto según sus unidades: agotado si no queda nada en ninguna; bajo si alguna unidad está
 * agotada o baja; disponible en los demás casos. (`PRODUCTO_DISPONIBILIDAD_SQL` del repositorio es su equivalente en SQL.)
 */
export function disponibilidadDe(
  unidades: readonly { cantidad: number; umbralBajo: number }[],
): DisponibilidadProducto {
  if (!unidades.length) return 'agotado';
  const estados = unidades.map(estadoStock);
  if (estados.every((e) => e === 'agotado')) return 'agotado';
  return estados.some((e) => e !== 'disponible') ? 'bajo' : 'disponible';
}

// ───────────── validación del producto completo ─────────────

export interface UnidadEntrada {
  id?: string;
  nombre: string;
  abreviatura: string;
  precio: number;
  esPrincipal: boolean;
  preciosVolumen: { cantidadMinima: number; precio: number }[];
  cantidad: number;
  umbralBajo: number;
}

export interface ProductoEntrada {
  nombre: string;
  categoriaId: string;
  marca: string;
  descripcion: string;
  grupoComparacion: string;
  activo: boolean;
  /** Sección del catálogo de la tienda: `null` = sin sección; `undefined` al actualizar = no cambia. */
  seccionId?: string | null;
  unidades: UnidadEntrada[];
}

/** Normaliza los textos antes de validar: recorta espacios y deja la abreviatura en minúsculas. */
export function limpiarProducto(p: ProductoEntrada): ProductoEntrada {
  return {
    ...p,
    nombre: p.nombre.trim(),
    marca: (p.marca ?? '').trim(),
    descripcion: (p.descripcion ?? '').trim(),
    grupoComparacion: (p.grupoComparacion ?? '').trim(),
    unidades: p.unidades.map((u) => ({
      ...u,
      nombre: u.nombre.trim(),
      abreviatura: u.abreviatura.trim().toLowerCase(),
    })),
  };
}

/** Unidad principal (la marcada, o la primera). */
export const unidadPrincipal = <U extends { esPrincipal: boolean }>(unidades: readonly U[]): U | undefined =>
  unidades.find((u) => u.esPrincipal) ?? unidades[0];

/**
 * Validación completa del producto. Devuelve `campo → mensaje` (`unidades.0.precio`,
 * `unidades.1.tramos.0.cantidadMinima`…); vacío = válido. Espera el producto ya normalizado con `limpiarProducto`.
 */
export function validarProducto(p: ProductoEntrada): Record<string, string> {
  const e: Record<string, string> = {};
  if (p.nombre.trim().length < 3) e['nombre'] = 'Escribe el nombre del producto (mínimo 3 letras).';
  if (!p.categoriaId) e['categoriaId'] = 'Elige una categoría.';
  if (p.grupoComparacion.trim() && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.grupoComparacion.trim())) {
    e['grupoComparacion'] = 'Usa solo minúsculas, números y guiones. Ejemplo: huevo-aa-cubeta.';
  }
  if (!p.unidades.length) e['unidades'] = 'Agrega al menos una unidad de comercialización.';
  else if (p.unidades.filter((u) => u.esPrincipal).length !== 1)
    e['unidades'] = 'Marca una sola unidad como principal.';

  const usadas = new Set<string>();
  const ids = new Set<string>();
  p.unidades.forEach((u, i) => {
    const k = `unidades.${i}`;
    if (u.id) {
      if (ids.has(u.id)) e[`${k}.id`] = 'Esa unidad está repetida.';
      ids.add(u.id);
    }
    if (!u.nombre.trim()) e[`${k}.nombre`] = 'Escribe el nombre de la unidad. Ejemplo: Cubeta x30.';
    if (!/^[a-z0-9]+$/.test(u.abreviatura))
      e[`${k}.abreviatura`] = 'Usa una sola palabra en minúsculas, sin tildes. Ejemplo: cubeta.';
    else if (usadas.has(u.abreviatura)) e[`${k}.abreviatura`] = 'Otra unidad ya usa esa abreviatura.';
    usadas.add(u.abreviatura);
    if (!esEntero(u.precio) || u.precio <= 0) e[`${k}.precio`] = 'Escribe el precio en pesos enteros, mayor a cero.';
    if (!esEntero(u.cantidad) || u.cantidad < 0) e[`${k}.cantidad`] = 'La cantidad debe ser un número entero, desde 0.';
    if (!esEntero(u.umbralBajo) || u.umbralBajo < 0)
      e[`${k}.umbralBajo`] = 'El umbral debe ser un número entero, desde 0.';
    validarTramos(u.precio, u.preciosVolumen).forEach((t, j) => {
      if (t?.cantidadMinima) e[`${k}.tramos.${j}.cantidadMinima`] = t.cantidadMinima;
      if (t?.precio) e[`${k}.tramos.${j}.precio`] = t.precio;
    });
  });
  return e;
}

/** Validación del ajuste de inventario de una unidad (`cantidad` y `umbralBajo` enteros, desde 0). */
export function validarInventario(cambio: { cantidad?: unknown; umbralBajo?: unknown }): Record<string, string> {
  const e: Record<string, string> = {};
  if (!esEntero(cambio.cantidad) || cambio.cantidad < 0)
    e['cantidad'] = 'La cantidad debe ser un número entero, desde 0.';
  if (cambio.umbralBajo !== undefined && (!esEntero(cambio.umbralBajo) || cambio.umbralBajo < 0)) {
    e['umbralBajo'] = 'El umbral debe ser un número entero, desde 0.';
  }
  return e;
}
