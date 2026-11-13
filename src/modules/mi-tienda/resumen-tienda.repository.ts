import { Injectable } from '@nestjs/common';
import type { EstadoAliado } from '../../common/types/dominio.js';
import { DatabaseService } from '../../database/database.service.js';
import type { PedidoDto, PedidoItemDto } from '../pedidos/dto/pedido.dto.js';
import type { VentaDia } from './domain/ventas.js';
import type { AlertaInventarioDto } from './dto/mi-tienda-respuestas.dto.js';

export interface TiendaResumen {
  id: string;
  slug: string;
  nombre: string;
  logo: string;
  estado: EstadoAliado;
  verificado: boolean;
  visitas: number;
  creadoEn: string;
}

export interface Contadores {
  pedidosPorAceptar: number;
  porEntregar: number;
  productos: number;
  productosActivos: number;
  coberturaMunicipios: number;
}

type FilaAlerta = Omit<AlertaInventarioDto, 'estado'>;

type FilaPedido = Omit<PedidoDto, 'items' | 'notas'> & {
  notas: string | null;
};

/** Consultas de solo lectura del panel del vendedor. Todas reciben el `aliadoId` de la sesión. */
@Injectable()
export class ResumenTiendaRepository {
  constructor(private readonly db: DatabaseService) {}

  tienda(aliadoId: string): Promise<TiendaResumen | undefined> {
    return this.db.fila<TiendaResumen>(
      `SELECT id, slug, nombre, logo, estado, verificado, visitas, created_at AS creado_en FROM aliados WHERE id = $1::uuid`,
      [aliadoId],
    );
  }

  /**
   * Ventas por día de entrega entre `desde` y `hasta` (inclusive, hora de Colombia). Una venta es un pedido
   * **entregado**; su día es el del último evento «entregado» (si falta el evento, la última actualización del pedido).
   */
  ventasPorDia(aliadoId: string, desde: string, hasta: string): Promise<VentaDia[]> {
    return this.db.filas<VentaDia>(
      `SELECT to_char(v.dia, 'YYYY-MM-DD') AS fecha, sum(v.subtotal) AS ventas, count(*) AS pedidos
         FROM (
           SELECT p.subtotal,
                  (COALESCE((SELECT max(e.created_at) FROM pedido_eventos e WHERE e.pedido_id = p.id AND e.estado = 'entregado'),
                            p.updated_at) AT TIME ZONE 'America/Bogota')::date AS dia
             FROM pedidos p
            WHERE p.aliado_id = $1::uuid AND p.estado = 'entregado'
         ) v
        WHERE v.dia BETWEEN $2::date AND $3::date
        GROUP BY v.dia
        ORDER BY v.dia`,
      [aliadoId, desde, hasta],
    );
  }

  /** Pedidos creados entre `desde` y `hasta` (inclusive, hora de Colombia), sin importar su estado. */
  async pedidosRecibidos(aliadoId: string, desde: string, hasta: string): Promise<number> {
    const fila = await this.db.fila<{ n: number }>(
      `SELECT count(*) AS n FROM pedidos
        WHERE aliado_id = $1::uuid AND (created_at AT TIME ZONE 'America/Bogota')::date BETWEEN $2::date AND $3::date`,
      [aliadoId, desde, hasta],
    );
    return fila?.n ?? 0;
  }

  async contadores(aliadoId: string): Promise<Contadores> {
    const fila = await this.db.fila<Contadores>(
      `SELECT (SELECT count(*) FROM pedidos WHERE aliado_id = $1::uuid AND estado = 'creado') AS pedidos_por_aceptar,
              (SELECT COALESCE(sum(subtotal), 0) FROM pedidos WHERE aliado_id = $1::uuid AND estado = 'confirmado') AS por_entregar,
              (SELECT count(*) FROM productos WHERE aliado_id = $1::uuid) AS productos,
              (SELECT count(*) FROM productos WHERE aliado_id = $1::uuid AND activo) AS productos_activos,
              (SELECT count(*) FROM aliado_cobertura WHERE aliado_id = $1::uuid) AS cobertura_municipios`,
      [aliadoId],
    );
    return fila ?? { pedidosPorAceptar: 0, porEntregar: 0, productos: 0, productosActivos: 0, coberturaMunicipios: 0 };
  }

  /** Unidades agotadas o en/bajo su umbral de los productos ACTIVOS (el estado lo calcula el servicio). */
  alertasInventario(aliadoId: string): Promise<FilaAlerta[]> {
    return this.db.filas<FilaAlerta>(
      `SELECT p.id AS producto_id, p.nombre AS producto_nombre, u.id AS unidad_id, u.nombre AS unidad_nombre,
              COALESCE(i.cantidad, 0) AS cantidad, COALESCE(i.umbral_bajo, 0) AS umbral_bajo,
              COALESCE(i.actualizado_en, u.updated_at) AS actualizado_en
         FROM productos p
         JOIN producto_unidades u ON u.producto_id = p.id
         LEFT JOIN inventarios i ON i.producto_unidad_id = u.id
        WHERE p.aliado_id = $1::uuid AND p.activo AND COALESCE(i.cantidad, 0) <= COALESCE(i.umbral_bajo, 0)`,
      [aliadoId],
    );
  }

  /** Pedidos en estado «Creado» de la tienda, los más antiguos primero. */
  async pedidosPorAceptar(aliadoId: string, limite: number): Promise<PedidoDto[]> {
    const filas = await this.db.filas<FilaPedido>(
      `SELECT p.id, p.codigo, p.origen, p.comprador_id, uc.nombre AS comprador_nombre, p.aliado_id, a.nombre AS aliado_nombre, p.estado,
              p.subtotal, p.costo_transporte, p.total, p.metodo_pago, p.municipio_entrega_id, m.nombre AS municipio_entrega_nombre,
              p.direccion_entrega, p.notas, p.created_at AS creado_en, p.updated_at AS actualizado_en
         FROM pedidos p
         JOIN usuarios uc ON uc.id = p.comprador_id
         JOIN aliados a ON a.id = p.aliado_id
         JOIN municipios m ON m.id = p.municipio_entrega_id
        WHERE p.aliado_id = $1::uuid AND p.estado = 'creado'
        ORDER BY p.created_at, p.codigo
        LIMIT $2`,
      [aliadoId, limite],
    );
    if (!filas.length) return [];

    const items = await this.db.filas<PedidoItemDto & { pedidoId: string }>(
      `SELECT id, pedido_id, producto_id, producto_unidad_id AS unidad_id, nombre_producto, nombre_unidad, cantidad, precio_unitario, subtotal
         FROM pedido_items WHERE pedido_id = ANY($1::uuid[]) ORDER BY pedido_id, posicion`,
      [filas.map((f) => f.id)],
    );
    return filas.map((f): PedidoDto => {
      const { notas, ...base } = f;
      return {
        ...base,
        items: items.filter((i) => i.pedidoId === f.id).map(({ pedidoId: _pedidoId, ...item }): PedidoItemDto => item),
        ...(notas ? { notas } : {}),
      };
    });
  }
}
