import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { EstadoAliado } from '../../common/types/dominio.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike, sinNulos } from '../../common/utils/texto.js';
import type { AliadoCoberturaDto } from '../aliados/dto/aliado.dto.js';
import type { AccionAliado } from './domain/aliados.js';
import type { AliadoAdminDto, CoberturaDetalleDto } from './dto/admin-respuestas.dto.js';

export interface FiltroAliadosAdmin {
  estado?: EstadoAliado;
  q?: string;
}

type FilaAliadoAdmin = Omit<AliadoAdminDto, 'cobertura' | 'categoriaIds' | 'categorias' | 'coberturaDetalle'>;

/** Estados en los que el pedido cuenta como venta (ver `domain/agregaciones.ts`). */
const ESTADOS_VENTA_SQL = `('confirmado', 'entregado', 'en_reclamacion')`;

/**
 * Las fechas y el motivo de la auditoría solo se exponen mientras corresponden al estado actual (así, si el seed
 * restaura una tienda a «pendiente», no queda a la vista una aprobación vieja).
 */
const COLUMNAS = `
  a.id, a.slug, a.nombre, a.logo, a.verificado, a.municipio_id, m.nombre AS municipio_nombre, d.nombre AS departamento_nombre,
  a.calificacion, a.num_calificaciones, a.usuario_id, a.descripcion, a.direccion, a.telefono, a.email, a.horario, a.metodos_pago,
  a.estado, a.visitas, a.lat, a.lng, a.created_at AS creado_en,
  CASE WHEN a.estado <> 'pendiente' THEN a.aprobado_en END AS aprobado_en,
  CASE WHEN a.estado = 'suspendido' THEN a.suspendido_en END AS suspendido_en,
  CASE WHEN a.estado = 'suspendido' THEN a.motivo_suspension END AS motivo_suspension,
  u.nombre AS propietario_nombre,
  (SELECT count(*) FROM productos p WHERE p.aliado_id = a.id) AS num_productos,
  (SELECT count(*) FROM productos p WHERE p.aliado_id = a.id AND p.activo) AS num_productos_activos,
  (SELECT count(*) FROM pedidos pe WHERE pe.aliado_id = a.id) AS num_pedidos,
  (SELECT COALESCE(sum(pe.subtotal), 0) FROM pedidos pe WHERE pe.aliado_id = a.id AND pe.estado IN ${ESTADOS_VENTA_SQL}) AS ventas,
  (SELECT COALESCE(sum(c.valor), 0) FROM comisiones c WHERE c.aliado_id = a.id AND c.estado <> 'anulada') AS comisiones_generadas`;

const DESDE = `
  FROM aliados a
  JOIN usuarios u ON u.id = a.usuario_id
  JOIN municipios m ON m.id = a.municipio_id
  JOIN departamentos d ON d.id = m.departamento_id`;

/** Estados en el orden en que el administrador los atiende: primero los pendientes. */
const PRIORIDAD_ESTADO = `CASE a.estado WHEN 'pendiente' THEN 0 WHEN 'aprobado' THEN 1 ELSE 2 END`;

@Injectable()
export class AliadosAdminRepository {
  constructor(private readonly db: DatabaseService) {}

  async listar(
    filtro: FiltroAliadosAdmin,
    ventana: VentanaPagina,
  ): Promise<{ aliados: AliadoAdminDto[]; total: number }> {
    const parametros: unknown[] = [];
    const p = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde = ['TRUE'];
    if (filtro.estado) donde.push(`a.estado = ${p(filtro.estado)}`);
    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(concat_ws(' ', a.nombre, u.nombre, m.nombre, d.nombre, a.email))) LIKE '%' || unaccent(lower(${p(escaparLike(filtro.q.trim()))})) || '%' ESCAPE '\\'`,
      );
    }
    const condicion = donde.join(' AND ');

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${DESDE} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { aliados: [], total };

    const filas = await this.db.filas<FilaAliadoAdmin>(
      `SELECT ${COLUMNAS} ${DESDE} WHERE ${condicion}
        ORDER BY ${PRIORIDAD_ESTADO}, unaccent(lower(a.nombre)), a.id
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { aliados: await this.hidratar(this.db, filas), total };
  }

  async buscar(id: string, ejecutor: Consulta = this.db): Promise<AliadoAdminDto | undefined> {
    const filas = await ejecutor.filas<FilaAliadoAdmin>(`SELECT ${COLUMNAS} ${DESDE} WHERE a.id = $1::uuid`, [id]);
    return (await this.hidratar(ejecutor, filas))[0];
  }

  /** Lee el estado de la tienda bloqueando su fila hasta el final de la transacción. */
  bloquear(tx: Consulta, id: string): Promise<{ id: string; estado: EstadoAliado } | undefined> {
    return tx.fila<{ id: string; estado: EstadoAliado }>(
      'SELECT id, estado FROM aliados WHERE id = $1::uuid FOR UPDATE',
      [id],
    );
  }

  /** Aplica la transición y deja constancia: cuándo se aprobó, o cuándo y por qué se suspendió. */
  async transicionar(tx: Consulta, id: string, accion: AccionAliado, motivo?: string): Promise<void> {
    switch (accion) {
      case 'aprobar':
        await tx.ejecutar(
          `UPDATE aliados
              SET estado = 'aprobado', verificado = true, aprobado_en = now(), suspendido_en = NULL, motivo_suspension = NULL
            WHERE id = $1::uuid`,
          [id],
        );
        break;
      case 'suspender':
        await tx.ejecutar(
          `UPDATE aliados SET estado = 'suspendido', suspendido_en = now(), motivo_suspension = $2 WHERE id = $1::uuid`,
          [id, motivo],
        );
        break;
      case 'reactivar':
        await tx.ejecutar(
          `UPDATE aliados SET estado = 'aprobado', suspendido_en = NULL, motivo_suspension = NULL WHERE id = $1::uuid`,
          [id],
        );
        break;
    }
  }

  /** Cobertura, categorías y sus nombres: cuatro consultas para toda la página (no una por tienda). */
  private async hidratar(ejecutor: Consulta, filas: FilaAliadoAdmin[]): Promise<AliadoAdminDto[]> {
    if (!filas.length) return [];
    const ids = filas.map((f) => f.id);
    const [cobertura, categorias] = await Promise.all([
      ejecutor.filas<CoberturaDetalleDto & { aliadoId: string }>(
        `SELECT ac.aliado_id, ac.municipio_id, m.nombre AS municipio_nombre, d.nombre AS departamento_nombre, ac.costo_envio, ac.dias_entrega
           FROM aliado_cobertura ac
           JOIN municipios m ON m.id = ac.municipio_id
           JOIN departamentos d ON d.id = m.departamento_id
          WHERE ac.aliado_id = ANY($1::uuid[])
          ORDER BY ac.dias_entrega, ac.costo_envio, m.nombre`,
        [ids],
      ),
      ejecutor.filas<{ aliadoId: string; categoriaId: string; categoriaNombre: string }>(
        `SELECT ac.aliado_id, ac.categoria_id, c.nombre AS categoria_nombre
           FROM aliado_categorias ac JOIN categorias c ON c.id = ac.categoria_id
          WHERE ac.aliado_id = ANY($1::uuid[])
          ORDER BY c.orden`,
        [ids],
      ),
    ]);

    return filas.map((f) => {
      const propias = cobertura.filter((c) => c.aliadoId === f.id);
      const categoriasPropias = categorias.filter((c) => c.aliadoId === f.id);
      return sinNulos({
        ...f,
        cobertura: propias.map((c): AliadoCoberturaDto => ({
          municipioId: c.municipioId,
          costoEnvio: c.costoEnvio,
          diasEntrega: c.diasEntrega,
        })),
        categoriaIds: categoriasPropias.map((c) => c.categoriaId),
        categorias: categoriasPropias.map((c) => c.categoriaNombre),
        coberturaDetalle: propias.map(({ aliadoId: _aliadoId, ...detalle }): CoberturaDetalleDto => detalle),
      }) as AliadoAdminDto;
    });
  }
}
