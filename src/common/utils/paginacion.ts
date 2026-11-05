import type { PaginacionDto } from '../dto/paginacion.dto.js';

export interface MetaPagina {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}

/** Respuesta paginada estándar: `{ data, meta }`. */
export interface Pagina<T> {
  data: T[];
  meta: MetaPagina;
}

export interface VentanaPagina {
  page: number;
  perPage: number;
  limite: number;
  desplazamiento: number;
}

export function resolverPagina(q: PaginacionDto, perPageDefecto = 12): VentanaPagina {
  const page = q.page ?? 1;
  const perPage = q.perPage ?? perPageDefecto;
  return { page, perPage, limite: perPage, desplazamiento: (page - 1) * perPage };
}

export function armarPagina<T>(data: T[], total: number, ventana: Pick<VentanaPagina, 'page' | 'perPage'>): Pagina<T> {
  return {
    data,
    meta: {
      page: ventana.page,
      perPage: ventana.perPage,
      total,
      totalPages: Math.max(1, Math.ceil(total / ventana.perPage)),
    },
  };
}
