import { armarPagina, resolverPagina } from './paginacion.js';

describe('paginación', () => {
  it('usa página 1 y el perPage por defecto del endpoint', () => {
    expect(resolverPagina({}, 12)).toEqual({ page: 1, perPage: 12, limite: 12, desplazamiento: 0 });
  });

  it('calcula el desplazamiento', () => {
    expect(resolverPagina({ page: 3, perPage: 10 })).toMatchObject({ limite: 10, desplazamiento: 20 });
  });

  it('arma { data, meta } con totalPages mínimo 1', () => {
    expect(armarPagina(['a'], 25, { page: 2, perPage: 10 })).toEqual({
      data: ['a'],
      meta: { page: 2, perPage: 10, total: 25, totalPages: 3 },
    });
    expect(armarPagina([], 0, { page: 1, perPage: 10 }).meta.totalPages).toBe(1);
  });
});
