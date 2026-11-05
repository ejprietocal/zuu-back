import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type { EstadoPedido } from '../../common/types/dominio.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike } from '../../common/utils/texto.js';
import type { ActorOperacion } from './dto/admin.dto.js';
import type { OperacionEventoDto } from './dto/admin-respuestas.dto.js';

export interface FiltroOperaciones {
  /** Estado al que pasó el pedido en el evento. */
  estado?: EstadoPedido;
  /** Tienda dueña del pedido. */
  aliadoId?: string;
  actorRol?: ActorOperacion;
  /** Días `YYYY-MM-DD` (hora de Colombia), inclusivos. */
  desde?: string;
  hasta?: string;
  /** Código del pedido (búsqueda parcial). */
  q?: string;
}

type FilaOperacion = Omit<OperacionEventoDto, 'nota'> & { nota: string | null };

/** Bitácora global de trazabilidad: los eventos (solo-inserción) de todos los pedidos. Solo lectura. */
@Injectable()
export class OperacionesAdminRepository {
  constructor(private readonly db: DatabaseService) {}

  async listar(
    filtro: FiltroOperaciones,
    ventana: VentanaPagina,
  ): Promise<{ eventos: OperacionEventoDto[]; total: number }> {
    const parametros: unknown[] = [];
    const p = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const dia = `(e.created_at AT TIME ZONE 'America/Bogota')::date`;
    const donde = ['TRUE'];
    if (filtro.estado) donde.push(`e.estado = ${p(filtro.estado)}`);
    if (filtro.aliadoId) donde.push(`pe.aliado_id = ${p(filtro.aliadoId)}::uuid`);
    if (filtro.actorRol) donde.push(`e.actor_rol = ${p(filtro.actorRol)}`);
    if (filtro.desde) donde.push(`${dia} >= ${p(filtro.desde)}::date`);
    if (filtro.hasta) donde.push(`${dia} <= ${p(filtro.hasta)}::date`);
    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(pe.codigo)) LIKE '%' || unaccent(lower(${p(escaparLike(filtro.q.trim()))})) || '%' ESCAPE '\\'`,
      );
    }
    const condicion = donde.join(' AND ');
    const desde = `
      FROM pedido_eventos e
      JOIN pedidos pe ON pe.id = e.pedido_id
      JOIN aliados a ON a.id = pe.aliado_id`;

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${desde} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { eventos: [], total };

    // Más reciente primero. Los eventos pueden venir con distinto desfase horario: se ordena por instante.
    const filas = await this.db.filas<FilaOperacion>(
      `SELECT e.id, e.pedido_id, e.estado_anterior, e.estado, e.actor_id, e.actor_nombre, e.actor_rol, e.nota,
              e.created_at AS creado_en, pe.codigo AS pedido_codigo, a.nombre AS aliado_nombre, pe.total
         ${desde} WHERE ${condicion}
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    // estadoAnterior y actorId son `null` por contrato; solo `nota` es opcional (se omite si no hay).
    return {
      eventos: filas.map(({ nota, ...resto }): OperacionEventoDto => (nota ? { ...resto, nota } : resto)),
      total,
    };
  }
}
