import { aFiltroListado } from './productos.service.js';

describe('aFiltroListado', () => {
  it('renombra los query params públicos al filtro del repositorio', () => {
    expect(
      aFiltroListado({ q: 'huevo', departamento: 'd', municipioProveedor: 'm', aliado: 'a', municipio: 'e', marca: 'X' }),
    ).toMatchObject({ q: 'huevo', departamentoId: 'd', municipioProveedorId: 'm', aliadoId: 'a', municipioId: 'e', marca: 'X' });
  });

  it('corrige un rango de precio invertido', () => {
    expect(aFiltroListado({ precioMin: 300, precioMax: 100 })).toMatchObject({ precioMin: 100, precioMax: 300 });
    expect(aFiltroListado({ precioMin: 100 })).toMatchObject({ precioMin: 100, precioMax: undefined });
  });
});
