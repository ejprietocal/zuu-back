import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { EstadoComision, EstadoPedido, MetodoPago } from '../../common/types/dominio.js';
import type { Rol } from '../../common/types/rol.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike, esUuid, sinNulos } from '../../common/utils/texto.js';
import type { EfectoComision } from './domain/pedido-estados.js';
import type { PagoDto, PedidoDto, PedidoEventoDto, PedidoItemDto } from './dto/pedido.dto.js';

/** A qué pedidos tiene acceso quien consulta. */
export type AlcancePedidos =
  | { tipo: 'todos' }
  | { tipo: 'tienda'; aliadoId: string }
  | { tipo: 'comprador'; usuarioId: string }
  | { tipo: 'ninguno' };

export interface FiltroListadoPedidos {
  estados?: EstadoPedido[];
  aliadoId?: string;
  q?: string;
}

/** Lo mínimo del pedido que necesita la transición de estado (leído con bloqueo de fila). */
export interface PedidoBloqueado {
  id: string;
  codigo: string;
  estado: EstadoPedido;
  aliadoId: string;
  compradorId: string;
  metodoPago: MetodoPago;
  total: number;
}

type FilaPedido = Omit<PedidoDto, 'items' | 'notas' | 'comision'> & {
  notas: string | null;
  comisionId: string | null;
  comisionPorcentaje: number | null;
  comisionValor: number | null;
  comisionNetoAliado: number | null;
  comisionEstado: EstadoComision | null;
};

const COLUMNAS = `
  p.id, p.codigo, p.origen, p.comprador_id, uc.nombre AS comprador_nombre, p.aliado_id, a.nombre AS aliado_nombre, p.estado,
  p.subtotal, p.costo_transporte, p.total, p.metodo_pago, p.municipio_entrega_id, m.nombre AS municipio_entrega_nombre,
  p.direccion_entrega, p.notas, p.created_at AS creado_en, p.updated_at AS actualizado_en,
  c.id AS comision_id, c.porcentaje AS comision_porcentaje, c.valor AS comision_valor, c.neto_aliado AS comision_neto_aliado,
  c.estado AS comision_estado`;

const DESDE = `
  FROM pedidos p
  JOIN usuarios uc ON uc.id = p.comprador_id
  JOIN aliados a ON a.id = p.aliado_id
  JOIN municipios m ON m.id = p.municipio_entrega_id
  LEFT JOIN comisiones c ON c.pedido_id = p.id`;

const referenciaDe = (id: string) => (esUuid(id) ? 'p.id' : 'p.codigo');

@Injectable()
export class PedidosRepository {
  constructor(private readonly db: DatabaseService) {}

  async listar(
    alcance: AlcancePedidos,
    filtro: FiltroListadoPedidos,
    ventana: VentanaPagina,
  ): Promise<{ pedidos: PedidoDto[]; total: number }> {
    if (alcance.tipo === 'ninguno') return { pedidos: [], total: 0 };

    const parametros: unknown[] = [];
    const p = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde: string[] = ['TRUE'];

    if (alcance.tipo === 'tienda') donde.push(`p.aliado_id = ${p(alcance.aliadoId)}::uuid`);
    if (alcance.tipo === 'comprador') donde.push(`p.comprador_id = ${p(alcance.usuarioId)}::uuid`);
    // El filtro por tienda solo tiene sentido para el administrador (los demás ya están acotados por alcance).
    if (alcance.tipo === 'todos' && filtro.aliadoId) donde.push(`p.aliado_id = ${p(filtro.aliadoId)}::uuid`);
    if (filtro.estados?.length) donde.push(`p.estado = ANY(${p(filtro.estados)}::text[])`);
    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(concat_ws(' ', p.codigo, uc.nombre, a.nombre,
           (SELECT string_agg(pi.nombre_producto, ' ') FROM pedido_items pi WHERE pi.pedido_id = p.id))))
         LIKE '%' || unaccent(lower(${p(escaparLike(filtro.q.trim()))})) || '%' ESCAPE '\\'`,
      );
    }
    const condicion = donde.join(' AND ');

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${DESDE} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { pedidos: [], total };

    const filas = await this.db.filas<FilaPedido>(
      `SELECT ${COLUMNAS} ${DESDE} WHERE ${condicion}
        ORDER BY p.created_at DESC, p.codigo DESC
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { pedidos: await this.hidratar(filas), total };
  }

  /** Por UUID o código (`ZA-2026-0002`). No aplica alcance: lo verifica el servicio. */
  async buscar(idOCodigo: string): Promise<PedidoDto | undefined> {
    const filas = await this.db.filas<FilaPedido>(`SELECT ${COLUMNAS} ${DESDE} WHERE ${referenciaDe(idOCodigo)} = $1`, [
      idOCodigo,
    ]);
    return (await this.hidratar(filas))[0];
  }

  /** Lee el pedido bloqueando su fila hasta el final de la transacción (evita dos cambios de estado simultáneos). */
  bloquear(tx: Consulta, idOCodigo: string): Promise<PedidoBloqueado | undefined> {
    return tx.fila<PedidoBloqueado>(
      `SELECT p.id, p.codigo, p.estado, p.aliado_id, p.comprador_id, p.metodo_pago, p.total
         FROM pedidos p WHERE ${referenciaDe(idOCodigo)} = $1 FOR UPDATE`,
      [idOCodigo],
    );
  }

  async eventos(pedidoId: string): Promise<PedidoEventoDto[]> {
    const filas = await this.db.filas<Omit<PedidoEventoDto, 'nota'> & { nota: string | null }>(
      `SELECT id, pedido_id, estado_anterior, estado, actor_id, actor_nombre, actor_rol, nota, created_at AS creado_en
         FROM pedido_eventos WHERE pedido_id = $1::uuid ORDER BY created_at, id`,
      [pedidoId],
    );
    // estadoAnterior y actorId son `null` por contrato; solo `nota` es opcional (se omite si no hay).
    return filas.map(({ nota, ...resto }): PedidoEventoDto => (nota ? { ...resto, nota } : resto));
  }

  async pagos(pedidoId: string): Promise<PagoDto[]> {
    const filas = await this.db.filas<PagoDto & { referencia: string | null }>(
      `SELECT id, pedido_id, metodo, valor, estado, referencia, fecha FROM pagos WHERE pedido_id = $1::uuid ORDER BY fecha, id`,
      [pedidoId],
    );
    return filas.map((f) => sinNulos(f) as PagoDto);
  }

  // ───────────── escritura (siempre dentro de una transacción) ─────────────

  async actualizarEstado(tx: Consulta, pedidoId: string, estado: EstadoPedido): Promise<void> {
    await tx.ejecutar('UPDATE pedidos SET estado = $2 WHERE id = $1::uuid', [pedidoId, estado]);
  }

  /** Agrega un evento de trazabilidad. Es la única operación de escritura sobre `pedido_eventos` (solo-inserción). */
  async registrarEvento(
    tx: Consulta,
    evento: {
      pedidoId: string;
      anterior: EstadoPedido | null;
      estado: EstadoPedido;
      actorId: string;
      actorNombre: string;
      actorRol: Rol;
      nota?: string;
    },
  ): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO pedido_eventos (pedido_id, estado_anterior, estado, actor_id, actor_nombre, actor_rol, nota)
       VALUES ($1::uuid, $2, $3, $4::uuid, $5, $6, $7)`,
      [
        evento.pedidoId,
        evento.anterior,
        evento.estado,
        evento.actorId,
        evento.actorNombre,
        evento.actorRol,
        evento.nota ?? null,
      ],
    );
  }

  /** Suma (`signo` = 1) o resta (`signo` = -1) al inventario las cantidades del pedido, sin bajar de cero. */
  async ajustarInventario(tx: Consulta, pedidoId: string, signo: 1 | -1): Promise<void> {
    await tx.ejecutar(
      `UPDATE inventarios i
          SET cantidad = GREATEST(0, i.cantidad + $2::int * it.cantidad), actualizado_en = now()
         FROM (SELECT producto_unidad_id, sum(cantidad)::int AS cantidad FROM pedido_items WHERE pedido_id = $1::uuid GROUP BY producto_unidad_id) it
        WHERE i.producto_unidad_id = it.producto_unidad_id`,
      [pedidoId, signo],
    );
  }

  /** Al confirmar: deja el pago como confirmado con su referencia (lo crea si el pedido no tenía uno). */
  async confirmarPago(tx: Consulta, pedido: PedidoBloqueado, referencia: string): Promise<void> {
    const actualizados = await tx.ejecutar(
      `UPDATE pagos SET estado = 'confirmado', referencia = $2, fecha = now(), valor = $3 WHERE pedido_id = $1::uuid`,
      [pedido.id, referencia, pedido.total],
    );
    if (actualizados === 0) {
      await tx.ejecutar(
        `INSERT INTO pagos (pedido_id, metodo, valor, estado, referencia) VALUES ($1::uuid, $2, $3, 'confirmado', $4)`,
        [pedido.id, pedido.metodoPago, pedido.total, referencia],
      );
    }
  }

  async rechazarPagoPendiente(tx: Consulta, pedidoId: string): Promise<void> {
    await tx.ejecutar(`UPDATE pagos SET estado = 'rechazado' WHERE pedido_id = $1::uuid AND estado = 'pendiente'`, [
      pedidoId,
    ]);
  }

  /**
   * Refleja el cambio de estado en la comisión del pedido y en su liquidación.
   * Una comisión ya pagada, o incluida en una liquidación cerrada/pagada, no se modifica desde aquí: los ajustes
   * posteriores al pago requieren un flujo propio (pendiente).
   */
  async aplicarEfectoComision(
    tx: Consulta,
    pedido: Pick<PedidoBloqueado, 'id' | 'aliadoId'>,
    efecto: EfectoComision,
  ): Promise<void> {
    const comision = await tx.fila<{
      id: string;
      estado: string;
      liquidacionId: string | null;
      liquidacionEstado: string | null;
    }>(
      `SELECT c.id, c.estado, c.liquidacion_id, l.estado AS liquidacion_estado
         FROM comisiones c LEFT JOIN liquidaciones l ON l.id = c.liquidacion_id
        WHERE c.pedido_id = $1::uuid FOR UPDATE OF c`,
      [pedido.id],
    );
    if (!comision) return;
    if (comision.estado === 'pagada' || (comision.liquidacionId && comision.liquidacionEstado !== 'abierta')) return;

    let liquidacionNueva: string | null = null;
    if (efecto.accion === 'confirmar') {
      liquidacionNueva = await this.liquidacionAbierta(tx, pedido.aliadoId);
      await tx.ejecutar(`UPDATE comisiones SET estado = 'confirmada', liquidacion_id = $2 WHERE id = $1::uuid`, [
        comision.id,
        liquidacionNueva,
      ]);
    } else if (efecto.accion === 'anular') {
      await tx.ejecutar(
        `UPDATE comisiones SET estado = 'anulada', valor = 0, neto_aliado = 0, liquidacion_id = NULL WHERE id = $1::uuid`,
        [comision.id],
      );
    } else {
      await tx.ejecutar(`UPDATE comisiones SET estado = 'pendiente', liquidacion_id = NULL WHERE id = $1::uuid`, [
        comision.id,
      ]);
    }

    for (const liquidacionId of new Set([comision.liquidacionId, liquidacionNueva])) {
      if (liquidacionId) await this.recalcularLiquidacion(tx, liquidacionId);
    }
  }

  /** La liquidación abierta del aliado para el mes en curso (la crea si no existe). */
  private async liquidacionAbierta(tx: Consulta, aliadoId: string): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO liquidaciones (aliado_id, periodo) VALUES ($1::uuid, to_char(now(), 'YYYY-MM'))
       ON CONFLICT (aliado_id, periodo) WHERE estado = 'abierta' DO UPDATE SET aliado_id = EXCLUDED.aliado_id
       RETURNING id`,
      [aliadoId],
    );
    if (!fila) throw new Error('No se pudo obtener la liquidación abierta.');
    return fila.id;
  }

  private async recalcularLiquidacion(tx: Consulta, liquidacionId: string): Promise<void> {
    await tx.ejecutar(
      `UPDATE liquidaciones l
          SET num_pedidos = s.n, total_ventas = s.ventas, total_comisiones = s.comisiones, neto_aliado = s.neto
         FROM (SELECT count(*)::int AS n, COALESCE(sum(base), 0) AS ventas, COALESCE(sum(valor), 0) AS comisiones,
                      COALESCE(sum(neto_aliado), 0) AS neto
                 FROM comisiones WHERE liquidacion_id = $1::uuid AND estado <> 'anulada') s
        WHERE l.id = $1::uuid`,
      [liquidacionId],
    );
  }

  // ───────────── mapeo ─────────────

  private async hidratar(filas: FilaPedido[]): Promise<PedidoDto[]> {
    if (!filas.length) return [];
    const items = await this.db.filas<PedidoItemDto & { pedidoId: string }>(
      `SELECT id, pedido_id, producto_id, producto_unidad_id AS unidad_id, nombre_producto, nombre_unidad, cantidad, precio_unitario, subtotal
         FROM pedido_items WHERE pedido_id = ANY($1::uuid[]) ORDER BY pedido_id, posicion`,
      [filas.map((f) => f.id)],
    );
    return filas.map((f): PedidoDto => {
      const { notas, comisionId, comisionPorcentaje, comisionValor, comisionNetoAliado, comisionEstado, ...base } = f;
      return {
        ...base,
        items: items
          .filter((i) => i.pedidoId === f.id)
          .map((i): PedidoItemDto => ({
            id: i.id,
            productoId: i.productoId,
            unidadId: i.unidadId,
            nombreProducto: i.nombreProducto,
            nombreUnidad: i.nombreUnidad,
            cantidad: i.cantidad,
            precioUnitario: i.precioUnitario,
            subtotal: i.subtotal,
          })),
        ...(notas ? { notas } : {}),
        ...(comisionId
          ? {
              comision: {
                id: comisionId,
                porcentaje: comisionPorcentaje ?? 0,
                valor: comisionValor ?? 0,
                netoAliado: comisionNetoAliado ?? 0,
                estado: comisionEstado ?? 'pendiente',
              },
            }
          : {}),
      };
    });
  }
}
