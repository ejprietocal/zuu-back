import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const leer = <T>(nombre: string): T[] =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'data', `${nombre}.json`), 'utf8')) as T[];

interface Pedido {
  codigo: string;
  estado: string;
  subtotal: number;
  costoTransporte: number;
  total: number;
  items: { cantidad: number; precioUnitario: number; subtotal: number }[];
}
interface Comision {
  pedidoCodigo: string;
  base: number;
  porcentaje: number;
  valor: number;
  netoAliado: number;
}

describe('datos semilla (los mismos del mockup)', () => {
  it('tienen el volumen esperado', () => {
    expect(leer('departamentos')).toHaveLength(3);
    expect(leer('municipios')).toHaveLength(8);
    expect(leer('categorias')).toHaveLength(7);
    expect(leer('productos')).toHaveLength(30);
    expect(leer('pedidos')).toHaveLength(10);
    expect(leer<{ estado: string }>('aliados').filter((a) => a.estado === 'aprobado')).toHaveLength(6);
  });

  it('los 10 pedidos cubren los 8 estados', () => {
    expect(new Set(leer<Pedido>('pedidos').map((p) => p.estado)).size).toBe(8);
  });

  it('los totales de cada pedido son coherentes (los CHECK de la base los exigen)', () => {
    for (const p of leer<Pedido>('pedidos')) {
      expect(p.total, p.codigo).toBe(p.subtotal + p.costoTransporte);
      expect(p.subtotal, p.codigo).toBe(p.items.reduce((s, i) => s + i.subtotal, 0));
      for (const i of p.items) expect(i.subtotal, p.codigo).toBe(i.cantidad * i.precioUnitario);
    }
  });

  it('caso del plan: ZA-2026-0002 → venta $2.000.000, comisión 3 % = $60.000, neto $1.940.000', () => {
    const c = leer<Comision>('comisiones').find((x) => x.pedidoCodigo === 'ZA-2026-0002');
    expect(c).toMatchObject({ base: 2_000_000, porcentaje: 3, valor: 60_000, netoAliado: 1_940_000 });
  });
});
