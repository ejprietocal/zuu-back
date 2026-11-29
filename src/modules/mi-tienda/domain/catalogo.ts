import { esUrlWeb } from '../../../common/utils/url.js';

/**
 * Reglas del catálogo propio de cada tienda: secciones y carga masiva de productos por archivo. Son las mismas que aplica
 * el panel del vendedor (`zuu-front/.../vendedor/utils/catalogo.ts`): el front muestra la vista previa con estos mensajes
 * y el servidor repite la validación antes de crear nada. Contrato: `docs/contrato-catalogo.md`.
 */

/** Máximo de secciones por tienda. */
export const MAX_SECCIONES = 30;
/** Largo del nombre de una sección (ya recortado). */
export const LARGO_SECCION = { min: 2, max: 40 } as const;
/** Filas por petición de importación (el front parte los archivos grandes en lotes). */
export const MAX_FILAS_IMPORTACION = 200;
/** Umbral de «bajo inventario» de los productos importados (el mismo que propone el formulario). */
export const UMBRAL_IMPORTACION = 10;
/** Nombre del grupo de los productos sin sección en la vitrina. */
export const NOMBRE_OTROS = 'Otros productos';

/** Columnas de la plantilla CSV, en orden. Las obligatorias: nombre, categoria, unidad, precio y existencias. */
export const COLUMNAS_CSV = [
  'nombre',
  'categoria',
  'seccion',
  'unidad',
  'precio',
  'existencias',
  'marca',
  'descripcion',
  'imagen',
] as const;

/** Mismos límites que el formulario de producto del panel (así lo importado se puede editar después sin errores). */
const LARGO = { nombre: 80, unidad: 40, abreviatura: 20, marca: 60, descripcion: 500, imagen: 500 } as const;

const esEntero = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

/** Sin tildes, en minúsculas, con los espacios colapsados: la forma con la que se comparan nombres. */
export const normalizar = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// ───────────── secciones ─────────────

/** Recorta y colapsa los espacios internos: «  Concentrados   y sales » → «Concentrados y sales». */
export const limpiarNombreSeccion = (nombre: string): string => nombre.replace(/\s+/g, ' ').trim();

/** Mensaje de error del nombre de una sección (ya limpio) o `null` si es válido. */
export function validarNombreSeccion(nombre: string): string | null {
  if (!nombre) return 'Escribe el nombre de la sección.';
  if (nombre.length < LARGO_SECCION.min || nombre.length > LARGO_SECCION.max) {
    return `Usa entre ${LARGO_SECCION.min} y ${LARGO_SECCION.max} letras. Ejemplo: Concentrados.`;
  }
  return null;
}

/** ¿Ya hay otra sección con ese nombre (sin distinguir mayúsculas ni tildes)? `exceptoId` = la que se está renombrando. */
export function nombreSeccionRepetido(
  nombre: string,
  secciones: readonly { id: string; nombre: string }[],
  exceptoId?: string,
): boolean {
  const clave = normalizar(nombre);
  return secciones.some((s) => s.id !== exceptoId && normalizar(s.nombre) === clave);
}

/** Un orden nuevo debe traer cada sección actual exactamente una vez. Devuelve el mensaje de error o `null`. */
export function validarOrden(ids: readonly string[], actuales: readonly string[]): string | null {
  const unicos = new Set(ids);
  const conjunto = new Set(actuales);
  if (unicos.size !== ids.length || ids.length !== conjunto.size || ids.some((id) => !conjunto.has(id))) {
    return 'Envía todas tus secciones, cada una una sola vez.';
  }
  return null;
}

// ───────────── importación por archivo ─────────────

/** Una fila del archivo tal como la envía el front (ya con números). `fila` es el número de fila en el archivo. */
export interface FilaImportacion {
  fila: number;
  nombre: string;
  categoria: string;
  seccion?: string | null;
  unidad: string;
  precio: number;
  existencias: number;
  marca?: string | null;
  descripcion?: string | null;
  imagen?: string | null;
}

export interface CategoriaImportable {
  id: string;
  slug: string;
  nombre: string;
}

/** Fila válida, normalizada y lista para crear el producto. */
export interface FilaLista {
  fila: number;
  nombre: string;
  categoriaId: string;
  /** Nombre limpio de la sección o `null` (sin sección). */
  seccion: string | null;
  unidad: string;
  abreviatura: string;
  precio: number;
  existencias: number;
  marca: string;
  descripcion: string;
  imagen: string | null;
}

export interface ErrorFila {
  fila: number;
  nombre: string;
  /** `columna → mensaje` (`nombre`, `categoria`, `seccion`, `unidad`, `precio`, `existencias`, `marca`, `descripcion`, `imagen`). */
  errores: Record<string, string>;
}

/** Abreviatura comparable de la unidad: la primera palabra, sin tildes ni números («Bulto 40 kg» → `bulto`). */
export const abreviaturaDeUnidad = (unidad: string): string =>
  (normalizar(unidad).match(/[a-z]+/)?.[0] ?? '').slice(0, LARGO.abreviatura);

/** Categoría por slug o por nombre, sin distinguir mayúsculas ni tildes («Ganadería», «ganaderia», `ganaderia`). */
export function buscarCategoria(
  texto: string,
  categorias: readonly CategoriaImportable[],
): CategoriaImportable | undefined {
  const clave = normalizar(texto);
  if (!clave) return undefined;
  return categorias.find((c) => c.slug === clave || normalizar(c.nombre) === clave);
}

/** Clave para detectar el mismo producto dos veces: nombre (sin tildes ni mayúsculas) + abreviatura de la unidad principal. */
export const claveProducto = (nombre: string, abreviatura: string): string => `${normalizar(nombre)}|${abreviatura}`;

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Valida una fila por separado (sin mirar el resto del archivo ni el catálogo). */
export function validarFila(
  f: FilaImportacion,
  categorias: readonly CategoriaImportable[],
): { lista: FilaLista } | { errores: Record<string, string> } {
  const e: Record<string, string> = {};
  const nombre = texto(f.nombre).replace(/\s+/g, ' ');
  const categoriaTexto = texto(f.categoria);
  const seccion = limpiarNombreSeccion(texto(f.seccion));
  const unidad = texto(f.unidad).replace(/\s+/g, ' ');
  const marca = texto(f.marca);
  const descripcion = texto(f.descripcion);
  const imagen = texto(f.imagen);

  if (nombre.length < 3) e['nombre'] = 'Escribe el nombre del producto (mínimo 3 letras).';
  else if (nombre.length > LARGO.nombre) e['nombre'] = `El nombre es muy largo (máximo ${LARGO.nombre} letras).`;

  const categoria = buscarCategoria(categoriaTexto, categorias);
  if (!categoriaTexto) e['categoria'] = 'Escribe la categoría (su nombre o su código).';
  else if (!categoria) {
    e['categoria'] =
      `No existe la categoría «${categoriaTexto}». Usa una de estas: ${categorias.map((c) => c.nombre).join(', ')}.`;
  }

  if (seccion) {
    const error = validarNombreSeccion(seccion);
    if (error) e['seccion'] = error;
  }

  const abreviatura = abreviaturaDeUnidad(unidad);
  if (!unidad) e['unidad'] = 'Escribe la unidad de venta. Ejemplo: Bulto 40 kg.';
  else if (unidad.length > LARGO.unidad) e['unidad'] = `La unidad es muy larga (máximo ${LARGO.unidad} letras).`;
  else if (!abreviatura) e['unidad'] = 'La unidad debe empezar con una palabra. Ejemplo: Bulto 40 kg.';

  if (!esEntero(f.precio) || f.precio <= 0) e['precio'] = 'Escribe el precio en pesos enteros, mayor a cero.';
  if (!esEntero(f.existencias) || f.existencias < 0)
    e['existencias'] = 'Las existencias deben ser un número entero, desde 0.';

  if (marca.length > LARGO.marca) e['marca'] = `La marca es muy larga (máximo ${LARGO.marca} letras).`;
  if (descripcion.length > LARGO.descripcion) e['descripcion'] = `La descripción pasa de ${LARGO.descripcion} letras.`;
  if (imagen && !esUrlWeb(imagen, LARGO.imagen))
    e['imagen'] = 'Usa un enlace completo que empiece por http:// o https://.';

  if (Object.keys(e).length || !categoria) return { errores: e };
  return {
    lista: {
      fila: f.fila,
      nombre,
      categoriaId: categoria.id,
      seccion: seccion || null,
      unidad,
      abreviatura,
      precio: f.precio,
      existencias: f.existencias,
      marca,
      descripcion,
      imagen: imagen || null,
    },
  };
}

export interface ContextoImportacion {
  categorias: readonly CategoriaImportable[];
  /** `claveProducto` de los productos que ya tiene la tienda (nombre + abreviatura de la unidad principal). */
  existentes: ReadonlySet<string>;
  /** Secciones que ya tiene la tienda. */
  secciones: readonly { nombre: string }[];
  maxSecciones?: number;
}

/** Lo que pasa con cada fila del archivo, en el mismo orden en que llegó. */
export type EntradaPlan = { lista: FilaLista; error?: undefined } | { error: ErrorFila; lista?: undefined };

export interface PlanImportacion {
  /** Una entrada por fila recibida, en el mismo orden. */
  entradas: EntradaPlan[];
  listas: FilaLista[];
  errores: ErrorFila[];
  /** Secciones que hay que crear, con el nombre como viene en la primera fila que la usa, en orden de aparición. */
  seccionesNuevas: string[];
}

/**
 * Revisa el archivo completo: cada fila por separado, los productos repetidos (en el archivo o ya en el catálogo) y las
 * secciones que habría que crear (sin pasar del máximo). Una fila con error no se crea; el resto sí.
 */
export function planificarImportacion(filas: readonly FilaImportacion[], ctx: ContextoImportacion): PlanImportacion {
  const max = ctx.maxSecciones ?? MAX_SECCIONES;
  const seccionesNuevas: string[] = [];
  const conocidas = new Set(ctx.secciones.map((s) => normalizar(s.nombre)));
  const vistas = new Map<string, number>();

  const revisar = (f: FilaImportacion): EntradaPlan => {
    const r = validarFila(f, ctx.categorias);
    if ('errores' in r) return { error: { fila: f.fila, nombre: texto(f.nombre), errores: r.errores } };
    const l = r.lista;
    const fallo = (errores: Record<string, string>): EntradaPlan => ({
      error: { fila: l.fila, nombre: l.nombre, errores },
    });
    const clave = claveProducto(l.nombre, l.abreviatura);
    const repetida = vistas.get(clave);
    if (repetida !== undefined) return fallo({ nombre: `Repite el producto de la fila ${repetida}.` });
    if (ctx.existentes.has(clave)) return fallo({ nombre: `Ya tienes «${l.nombre}» (${l.unidad}) en tu catálogo.` });
    if (l.seccion && !conocidas.has(normalizar(l.seccion))) {
      if (conocidas.size >= max) {
        return fallo({ seccion: `Ya tienes ${max} secciones: usa una que exista o deja la sección vacía.` });
      }
      conocidas.add(normalizar(l.seccion));
      seccionesNuevas.push(l.seccion);
    }
    vistas.set(clave, l.fila);
    return { lista: l };
  };

  const entradas = filas.map(revisar);
  return {
    entradas,
    listas: entradas.flatMap((e) => (e.lista ? [e.lista] : [])),
    errores: entradas.flatMap((e) => (e.error ? [e.error] : [])),
    seccionesNuevas,
  };
}

/**
 * Cuántas de las filas válidas pueden quedar visibles con el límite de publicaciones del plan (`null` = sin límite) y
 * cuántas sobran. Las que sobran se rechazan o se crean ocultas, según lo que pida el vendedor.
 */
export function repartirCupo(
  validas: number,
  usadas: number,
  limite: number | null,
): { visibles: number; ocultas: number } {
  if (limite === null) return { visibles: validas, ocultas: 0 };
  const cupo = Math.max(0, limite - usadas);
  const visibles = Math.min(validas, cupo);
  return { visibles, ocultas: validas - visibles };
}

/** Explicación del límite cuando el lote no cabe (la usa el error `LIMITE_MEMBRESIA` de la importación). */
export function mensajeLimiteImportacion(limite: number, usadas: number, validas: number): string {
  const cupo = Math.max(0, limite - usadas);
  const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
  const caben = cupo === 0 ? 'ya no cabe ninguno más' : cupo === 1 ? 'solo cabe 1 más' : `solo caben ${cupo} más`;
  return (
    `Tu membresía permite ${plural(limite, 'publicación activa', 'publicaciones activas')}: ya tienes ${usadas} y este ` +
    `archivo trae ${plural(validas, 'producto válido', 'productos válidos')}, así que ${caben}. ` +
    'Importa el resto como ocultos (no cuentan para el límite) o mejora tu nivel.'
  );
}
