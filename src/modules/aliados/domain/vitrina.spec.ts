import { agruparVitrina } from './vitrina.js';

const p = (id: string, seccionId: string | null) => ({ id, seccionId });

describe('vitrina por secciones', () => {
  it('agrupa la muestra por sección en el orden de la tienda y deja «Otros productos» al final', () => {
    const r = agruparVitrina(
      {
        secciones: [
          { id: 's2', nombre: 'Huevos', orden: 1, total: 3 },
          { id: 's1', nombre: 'Concentrados', orden: 2, total: 1 },
        ],
        otros: 2,
      },
      [p('a', 's1'), p('b', 's2'), p('c', null), p('d', 's2')],
    );
    expect(r.total).toBe(6);
    expect(r.secciones.map((s) => [s.nombre, s.total, s.productos.map((x) => x.id)])).toEqual([
      ['Huevos', 3, ['b', 'd']],
      ['Concentrados', 1, ['a']],
    ]);
    expect(r.otros).toEqual({ nombre: 'Otros productos', total: 2, productos: [p('c', null)] });
  });

  it('no muestra secciones vacías y funciona sin secciones', () => {
    const r = agruparVitrina({ secciones: [{ id: 's1', nombre: 'Vacía', orden: 1, total: 0 }], otros: 1 }, [
      p('a', null),
    ]);
    expect(r.secciones).toEqual([]);
    expect(r.total).toBe(1);
    expect(agruparVitrina({ secciones: [], otros: 0 }, []).otros.total).toBe(0);
  });
});
