import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { EstadoPedido, MetodoPago } from '../../common/types/dominio.js';
import type { Rol } from '../../common/types/rol.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike, esUuid, sinNulos } from '../../common/utils/texto.js';
import type { AlcancePedidos } from './domain/alcance.js';
import type { PagoDto, PedidoDto, PedidoEventoDto, PedidoItemDto } from './dto/pedido.dto.js';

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

type FilaPedido = Omit<PedidoDto, 'items' | 'notas'> & {
  notas: string | null;
};

const COLUMNAS = `
  p.id, p.codigo, p.origen, p.comprador_id, uc.nombre AS comprador_nombre, p.aliado_id, a.nombre AS aliado_nombre, p.estado,
  p.subtotal, p.costo_transporte, p.total, p.metodo_pago, p.municipio_entrega_id, m.nombre AS municipio_entrega_nombre,
  p.direccion_entrega, p.notas, p.created_at AS creado_en, p.updated_at AS actualizado_en`;

const DESDE = `
  FROM pedidos p
  JOIN usuarios uc ON uc.id = p.comprador_id
  JOIN aliados a ON a.id = p.aliado_id
  JOIN municipios m ON m.id = p.municipio_entrega_id`;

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

  // ───────────── mapeo ─────────────

  private async hidratar(filas: FilaPedido[]): Promise<PedidoDto[]> {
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
      };
    });
  }
}
