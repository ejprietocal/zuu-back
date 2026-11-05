import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import type { MetodoPago, OrigenPedido } from '../../common/types/dominio.js';
import type { ReglaComision } from '../comisiones/domain/comisiones.js';
import type { LineaPedido, UnidadDisponible } from './domain/nuevo-pedido.js';

export interface DatosPedidoNuevo {
  codigo: string;
  origen: OrigenPedido;
  compradorId: string;
  aliadoId: string;
  subtotal: number;
  costoTransporte: number;
  total: number;
  metodoPago: MetodoPago;
  municipioEntregaId: string;
  direccionEntrega: string;
  notas?: string;
}

export interface DatosComisionNueva {
  pedidoId: string;
  aliadoId: string;
  categoriaId: string;
  base: number;
  porcentaje: number;
  valor: number;
  netoAliado: number;
}

/**
 * Lecturas y escrituras de la creación de un pedido. Todo recibe el ejecutor `tx` de la transacción en curso:
 * nunca se usa el pool dentro de ella (con muchas altas simultáneas, cada transacción retendría una conexión
 * esperando otra y el pool se agotaría).
 */
@Injectable()
export class PedidosCreacionRepository {
  async comprador(tx: Consulta, id: string): Promise<{ nombre: string; activo: boolean } | undefined> {
    return tx.fila('SELECT nombre, activo FROM usuarios WHERE id = $1::uuid', [id]);
  }

  async aliado(tx: Consulta, id: string): Promise<{ nombre: string; estado: string } | undefined> {
    return tx.fila('SELECT nombre, estado FROM aliados WHERE id = $1::uuid', [id]);
  }

  async existeMunicipio(tx: Consulta, id: string): Promise<boolean> {
    return !!(await tx.fila('SELECT 1 FROM municipios WHERE id = $1::uuid', [id]));
  }

  /** Costo de envío por pedido de la tienda hasta ese municipio; `undefined` si no entrega allí. */
  async cobertura(
    tx: Consulta,
    aliadoId: string,
    municipioId: string,
  ): Promise<{ costoEnvio: number; diasEntrega: number } | undefined> {
    return tx.fila(
      'SELECT costo_envio, dias_entrega FROM aliado_cobertura WHERE aliado_id = $1::uuid AND municipio_id = $2::uuid',
      [aliadoId, municipioId],
    );
  }

  /**
   * Unidades pedidas que SON de un producto activo de la tienda, con precio, tramos por volumen y existencias.
   * Las que no aparezcan aquí no se pueden comprar (no existen, son de otra tienda o están inactivas).
   */
  async unidadesDeLaTienda(tx: Consulta, aliadoId: string, unidadIds: readonly string[]): Promise<UnidadDisponible[]> {
    return tx.filas<UnidadDisponible>(
      `SELECT u.id AS unidad_id, p.id AS producto_id, p.categoria_id, p.nombre AS nombre_producto, u.nombre AS nombre_unidad,
              u.precio, COALESCE(i.cantidad, 0) AS stock,
              COALESCE((SELECT json_agg(json_build_object('cantidadMinima', pv.cantidad_minima, 'precio', pv.precio))
                          FROM producto_precios_volumen pv WHERE pv.producto_unidad_id = u.id), '[]'::json) AS precios_volumen
         FROM producto_unidades u
         JOIN productos p ON p.id = u.producto_id
         LEFT JOIN inventarios i ON i.producto_unidad_id = u.id
        WHERE u.id = ANY($1::uuid[]) AND p.aliado_id = $2::uuid AND p.activo`,
      [unidadIds, aliadoId],
    );
  }

  /** Reglas de comisión activas (dentro de la transacción; el dominio decide cuál aplica). */
  reglasDeComision(tx: Consulta): Promise<ReglaComision[]> {
    return tx.filas<ReglaComision>(
      'SELECT alcance, aliado_id, categoria_id, tipo_operacion, porcentaje, activo FROM comision_config WHERE activo',
    );
  }

  async insertarPedido(tx: Consulta, pedido: DatosPedidoNuevo): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO pedidos (codigo, origen, comprador_id, aliado_id, estado, subtotal, costo_transporte, total, metodo_pago,
                            municipio_entrega_id, direccion_entrega, notas)
       VALUES ($1, $2, $3::uuid, $4::uuid, 'creado', $5, $6, $7, $8, $9::uuid, $10, $11) RETURNING id`,
      [
        pedido.codigo,
        pedido.origen,
        pedido.compradorId,
        pedido.aliadoId,
        pedido.subtotal,
        pedido.costoTransporte,
        pedido.total,
        pedido.metodoPago,
        pedido.municipioEntregaId,
        pedido.direccionEntrega,
        pedido.notas ?? null,
      ],
    );
    if (!fila) throw new Error('El INSERT del pedido no devolvió id.');
    return fila.id;
  }

  /** Los renglones del pedido con la «foto» del nombre y del precio pactado, en una sola sentencia. */
  async insertarItems(tx: Consulta, pedidoId: string, lineas: readonly LineaPedido[]): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO pedido_items (pedido_id, posicion, producto_id, producto_unidad_id, nombre_producto, nombre_unidad,
                                cantidad, precio_unitario, subtotal)
       SELECT $1::uuid, t.posicion, t.producto_id, t.unidad_id, t.nombre_producto, t.nombre_unidad, t.cantidad,
              t.precio_unitario, t.subtotal
         FROM unnest($2::int[], $3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::int[], $8::numeric[], $9::numeric[])
              AS t(posicion, producto_id, unidad_id, nombre_producto, nombre_unidad, cantidad, precio_unitario, subtotal)`,
      [
        pedidoId,
        lineas.map((_, i) => i),
        lineas.map((l) => l.productoId),
        lineas.map((l) => l.unidadId),
        lineas.map((l) => l.nombreProducto),
        lineas.map((l) => l.nombreUnidad),
        lineas.map((l) => l.cantidad),
        lineas.map((l) => l.precioUnitario),
        lineas.map((l) => l.subtotal),
      ],
    );
  }

  /** La comisión nace «pendiente» con el porcentaje congelado al momento de la venta. */
  async insertarComision(tx: Consulta, c: DatosComisionNueva): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO comisiones (pedido_id, aliado_id, categoria_id, base, porcentaje, valor, neto_aliado, estado)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, 'pendiente')`,
      [c.pedidoId, c.aliadoId, c.categoriaId, c.base, c.porcentaje, c.valor, c.netoAliado],
    );
  }
}
