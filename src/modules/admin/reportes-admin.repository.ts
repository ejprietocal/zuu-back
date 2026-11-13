import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type { EstadoAliado } from '../../common/types/dominio.js';
import { ESTADOS_VENTA } from './domain/agregaciones.js';
import type { ConteoEstadoPedido, ConteoRol, FilaComisionEstado, PedidoVenta } from './domain/agregaciones.js';

/** Rango de meses `YYYY-MM` inclusivos; sin valores = todo el histórico. */
export interface RangoMeses {
  desde?: string;
  hasta?: string;
}

interface FilaVenta {
  pedidoId: string;
  mes: string;
  aliadoId: string;
  aliadoNombre: string;
  subtotal: number;
  comision: number;
  categoriaId: string;
  categoriaNombre: string;
  itemSubtotal: number;
}

/** Mes (`YYYY-MM`, hora de Colombia) de una fecha. */
const mesDe = (columna: string): string => `to_char(${columna} AT TIME ZONE 'America/Bogota', 'YYYY-MM')`;

/** Lecturas agregadas del panel general y de los reportes de administración. */
@Injectable()
export class ReportesAdminRepository {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Pedidos que cuentan como venta (confirmados, entregados o en reclamación) creados en el rango de meses, con sus
   * ítems por categoría. La comisión es la de la tabla de comisiones (0 si el pedido no tiene).
   */
  async pedidosVenta(rango: RangoMeses = {}): Promise<PedidoVenta[]> {
    const filas = await this.db.filas<FilaVenta>(
      `SELECT pe.id AS pedido_id, ${mesDe('pe.created_at')} AS mes, pe.aliado_id, a.nombre AS aliado_nombre, pe.subtotal,
              COALESCE(c.valor, 0) AS comision, pr.categoria_id, ca.nombre AS categoria_nombre, it.subtotal AS item_subtotal
         FROM pedidos pe
         JOIN aliados a ON a.id = pe.aliado_id
         LEFT JOIN comisiones c ON c.pedido_id = pe.id
         JOIN pedido_items it ON it.pedido_id = pe.id
         JOIN productos pr ON pr.id = it.producto_id
         JOIN categorias ca ON ca.id = pr.categoria_id
        WHERE pe.estado = ANY($1::text[])
          AND ($2::text IS NULL OR ${mesDe('pe.created_at')} >= $2::text)
          AND ($3::text IS NULL OR ${mesDe('pe.created_at')} <= $3::text)
        ORDER BY pe.created_at, pe.id, it.posicion, it.id`,
      [ESTADOS_VENTA, rango.desde ?? null, rango.hasta ?? null],
    );

    const pedidos = new Map<string, PedidoVenta>();
    for (const f of filas) {
      let pedido = pedidos.get(f.pedidoId);
      if (!pedido) {
        pedido = {
          id: f.pedidoId,
          mes: f.mes,
          aliadoId: f.aliadoId,
          aliadoNombre: f.aliadoNombre,
          subtotal: f.subtotal,
          comision: f.comision,
          items: [],
        };
        pedidos.set(f.pedidoId, pedido);
      }
      pedido.items.push({ categoriaId: f.categoriaId, categoriaNombre: f.categoriaNombre, subtotal: f.itemSubtotal });
    }
    return [...pedidos.values()];
  }

  /** Cantidad y subtotal de productos de los pedidos, por estado (solo los estados que existen). */
  pedidosPorEstado(): Promise<ConteoEstadoPedido[]> {
    return this.db.filas<ConteoEstadoPedido>(
      'SELECT estado, count(*) AS cantidad, COALESCE(sum(subtotal), 0) AS valor FROM pedidos GROUP BY estado',
    );
  }

  /** Comisiones por estado, opcionalmente solo las creadas en el rango de meses (solo los estados que existen). */
  comisionesPorEstado(rango: RangoMeses = {}): Promise<FilaComisionEstado[]> {
    return this.db.filas<FilaComisionEstado>(
      `SELECT estado, count(*) AS cantidad, COALESCE(sum(base), 0) AS base, COALESCE(sum(valor), 0) AS valor
         FROM comisiones
        WHERE ($1::text IS NULL OR ${mesDe('created_at')} >= $1::text)
          AND ($2::text IS NULL OR ${mesDe('created_at')} <= $2::text)
        GROUP BY estado`,
      [rango.desde ?? null, rango.hasta ?? null],
    );
  }

  async totalesUsuarios(): Promise<{ total: number; activos: number }> {
    const fila = await this.db.fila<{ total: number; activos: number }>(
      'SELECT count(*) AS total, count(*) FILTER (WHERE activo) AS activos FROM usuarios',
    );
    return fila ?? { total: 0, activos: 0 };
  }

  /** Usuarios y usuarios activos por rol (solo los roles que tienen alguno). */
  usuariosPorRol(): Promise<ConteoRol[]> {
    return this.db.filas<ConteoRol>(
      `SELECT r.codigo AS rol, count(*) AS total, count(*) FILTER (WHERE u.activo) AS activos
         FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id JOIN usuarios u ON u.id = ur.usuario_id
        GROUP BY r.codigo`,
    );
  }

  async aliadosPorEstado(): Promise<Record<EstadoAliado, number>> {
    const filas = await this.db.filas<{ estado: EstadoAliado; cantidad: number }>(
      'SELECT estado, count(*) AS cantidad FROM aliados GROUP BY estado',
    );
    const conteo: Record<EstadoAliado, number> = { pendiente: 0, aprobado: 0, suspendido: 0 };
    for (const f of filas) conteo[f.estado] = f.cantidad;
    return conteo;
  }

  /** Experiencias: establecimientos en estado `pendiente` que el administrador puede resolver (si tienen dueño, debe estar activo). */
  async establecimientosPorAprobar(): Promise<number> {
    const fila = await this.db.fila<{ n: number }>(
      `SELECT count(*) AS n
         FROM establecimientos est LEFT JOIN usuarios u ON u.id = est.usuario_id
        WHERE est.estado = 'pendiente' AND (est.usuario_id IS NULL OR u.activo)`,
    );
    return fila?.n ?? 0;
  }

  /** Fichas «en revisión» que el administrador puede resolver: completas, activas, sin verificar, de usuarios activos con el rol vigente. */
  async profesionalesPorVerificar(): Promise<number> {
    const fila = await this.db.fila<{ n: number }>(
      `SELECT count(*) AS n
         FROM profesionales p JOIN usuarios u ON u.id = p.usuario_id AND u.activo
        WHERE p.activo AND NOT p.verificado AND p.ficha_completa
          AND EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                       WHERE ur.usuario_id = u.id AND r.codigo = 'profesional')`,
    );
    return fila?.n ?? 0;
  }

  async liquidacionesPorPagar(): Promise<number> {
    const fila = await this.db.fila<{ n: number }>(`SELECT count(*) AS n FROM liquidaciones WHERE estado <> 'pagada'`);
    return fila?.n ?? 0;
  }
}
