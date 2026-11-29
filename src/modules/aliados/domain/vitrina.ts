import { NOMBRE_OTROS } from '../../mi-tienda/domain/catalogo.js';

/**
 * Arma la vitrina pública de una tienda por las secciones de su catálogo propio: cada sección con productos visibles (en
 * el orden de la tienda) con su muestra, y al final «Otros productos» con los que no tienen sección.
 */

export interface ConteoSeccion {
  id: string;
  nombre: string;
  orden: number;
  total: number;
}

export interface CatalogoAgrupado<P> {
  total: number;
  secciones: (ConteoSeccion & { productos: P[] })[];
  otros: { nombre: string; total: number; productos: P[] };
}

export function agruparVitrina<P extends { seccionId: string | null }>(
  conteos: { secciones: readonly ConteoSeccion[]; otros: number },
  muestra: readonly P[],
): CatalogoAgrupado<P> {
  const secciones = conteos.secciones
    .filter((s) => s.total > 0)
    .map((s) => ({ ...s, productos: muestra.filter((p) => p.seccionId === s.id) }));
  return {
    total: secciones.reduce((suma, s) => suma + s.total, 0) + conteos.otros,
    secciones,
    otros: { nombre: NOMBRE_OTROS, total: conteos.otros, productos: muestra.filter((p) => p.seccionId === null) },
  };
}
