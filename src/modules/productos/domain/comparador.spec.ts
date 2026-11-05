import type { ProductoConAliadoDto, ProductoUnidadDto } from '../dto/producto.dto.js';
import { armarComparacion, type CandidatoOferta } from './comparador.js';

const unidad = (
  precio: number,
  stock: number,
  tramos: { cantidadMinima: number; precio: number }[] = [],
): ProductoUnidadDto => ({
  id: `u-${precio}`,
  nombre: 'Cubeta x30',
  abreviatura: 'cubeta',
  precio,
  esPrincipal: true,
  preciosVolumen: tramos.map((t, i) => ({ id: `t${i}`, ...t })),
  inventario: { cantidad: stock, umbralBajo: 5, actualizadoEn: '2026-11-04T06:00:00-05:00' },
});

const candidato = (
  nombre: string,
  u: ProductoUnidadDto,
  cobertura: { costoEnvio: number; diasEntrega: number } | null,
): CandidatoOferta => ({ producto: { id: nombre, nombre } as ProductoConAliadoDto, unidad: u, cobertura });

describe('armarComparacion', () => {
  const candidatos = [
    candidato('barato-lejos', unidad(15_000, 100), { costoEnvio: 400_000, diasEntrega: 3 }),
    candidato('medio-cerca', unidad(16_000, 100), { costoEnvio: 20_000, diasEntrega: 1 }),
    candidato('no-llega', unidad(10_000, 100), null),
    candidato('sin-stock', unidad(12_000, 5), { costoEnvio: 10_000, diasEntrega: 1 }),
  ];

  it('ordena por costo total (precio + transporte), no por precio de lista', () => {
    const ofertas = armarComparacion(candidatos, 50);
    expect(ofertas.map((o) => o.producto.id)).toEqual(['medio-cerca', 'barato-lejos', 'sin-stock', 'no-llega']);
    expect(ofertas[0].costoTotal).toBe(16_000 * 50 + 20_000);
    expect(ofertas[1].costoTotal).toBe(15_000 * 50 + 400_000);
  });

  it('marca como mejor solo la primera oferta que llega y tiene stock suficiente', () => {
    const ofertas = armarComparacion(candidatos, 50);
    expect(ofertas.filter((o) => o.esMejor).map((o) => o.producto.id)).toEqual(['medio-cerca']);
  });

  it('calcula el ahorro frente a la oferta apta más cara', () => {
    const [mejor, peor] = armarComparacion(candidatos, 50);
    expect(peor.ahorro).toBe(0);
    expect(mejor.ahorro).toBe(15_000 * 50 + 400_000 - (16_000 * 50 + 20_000));
  });

  it('las ofertas que no llegan no tienen costo total ni transporte, y van al final', () => {
    const ofertas = armarComparacion(candidatos, 1);
    const ultima = ofertas.at(-1)!;
    expect(ultima.producto.id).toBe('no-llega');
    expect(ultima).toMatchObject({ cubreMunicipio: false, costoTotal: null, costoTransporte: null, diasEntrega: null });
  });

  it('marca como no disponible la oferta cuyo stock no alcanza para la cantidad pedida', () => {
    const oferta = armarComparacion(candidatos, 50).find((o) => o.producto.id === 'sin-stock')!;
    expect(oferta.disponible).toBe(false);
    expect(oferta.stock).toBe(5);
    expect(oferta.esMejor).toBe(false);
  });

  it('aplica el descuento por volumen según la cantidad comparada', () => {
    const conTramo = [
      candidato('a', unidad(16_500, 500, [{ cantidadMinima: 100, precio: 15_500 }]), { costoEnvio: 0, diasEntrega: 1 }),
    ];
    expect(armarComparacion(conTramo, 99)[0].precioUnitario).toBe(16_500);
    expect(armarComparacion(conTramo, 100)[0]).toMatchObject({ precioUnitario: 15_500, subtotal: 1_550_000 });
  });

  it('sin candidatos devuelve una lista vacía', () => {
    expect(armarComparacion([], 10)).toEqual([]);
  });
});
