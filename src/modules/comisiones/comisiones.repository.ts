import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { sinNulos } from '../../common/utils/texto.js';
import type { ReglaComision } from './domain/comisiones.js';
import type { ComisionDto, LiquidacionDto } from './dto/comision.dto.js';

export interface FiltroListadoComisiones {
  /** `undefined` = todas las tiendas (solo administrador). */
  aliadoId?: string;
  estado?: string;
  periodo?: string;
}

const COLUMNAS_LIQUIDACION = `l.id, l.aliado_id, a.nombre AS aliado_nombre, l.periodo, l.num_pedidos, l.total_ventas, l.total_comisiones,
       l.neto_aliado, l.estado, l.pagada_en, l.created_at AS creado_en`;
const DESDE_LIQUIDACION = 'FROM liquidaciones l JOIN aliados a ON a.id = l.aliado_id';

@Injectable()
export class ComisionesRepository {
  constructor(private readonly db: DatabaseService) {}

  async listarComisiones(
    filtro: FiltroListadoComisiones,
    ventana: VentanaPagina,
  ): Promise<{ comisiones: ComisionDto[]; total: number }> {
    const parametros: unknown[] = [];
    const p = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde = ['TRUE'];
    if (filtro.aliadoId) donde.push(`c.aliado_id = ${p(filtro.aliadoId)}::uuid`);
    if (filtro.estado) donde.push(`c.estado = ${p(filtro.estado)}`);
    // El periodo se evalúa en hora de Colombia (la sesión ya usa America/Bogota).
    if (filtro.periodo) donde.push(`to_char(c.created_at, 'YYYY-MM') = ${p(filtro.periodo)}`);
    const condicion = donde.join(' AND ');
    const desde = `FROM comisiones c JOIN pedidos pe ON pe.id = c.pedido_id JOIN aliados a ON a.id = c.aliado_id`;

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${desde} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { comisiones: [], total };

    const filas = await this.db.filas<ComisionDto & { liquidacionId: string | null }>(
      `SELECT c.id, c.pedido_id, pe.codigo AS pedido_codigo, c.aliado_id, a.nombre AS aliado_nombre, c.categoria_id, c.base, c.porcentaje,
              c.valor, c.neto_aliado, c.estado, c.liquidacion_id, c.created_at AS creado_en, c.updated_at AS actualizado_en
         ${desde} WHERE ${condicion}
        ORDER BY c.created_at DESC, c.id
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { comisiones: filas.map((f) => sinNulos(f) as ComisionDto), total };
  }

  async listarLiquidaciones(filtro: {
    aliadoId?: string;
    estado?: string;
    periodo?: string;
  }): Promise<LiquidacionDto[]> {
    const filas = await this.db.filas<LiquidacionDto & { pagadaEn: string | null }>(
      `SELECT ${COLUMNAS_LIQUIDACION}
         ${DESDE_LIQUIDACION}
        WHERE ($1::uuid IS NULL OR l.aliado_id = $1::uuid) AND ($2::text IS NULL OR l.estado = $2::text)
          AND ($3::text IS NULL OR l.periodo = $3::text)
        ORDER BY l.periodo DESC, a.nombre, l.created_at DESC`,
      [filtro.aliadoId ?? null, filtro.estado ?? null, filtro.periodo ?? null],
    );
    return filas.map((f) => sinNulos(f) as LiquidacionDto);
  }

  async liquidacion(id: string, ejecutor: Consulta = this.db): Promise<LiquidacionDto | undefined> {
    const fila = await ejecutor.fila<LiquidacionDto & { pagadaEn: string | null }>(
      `SELECT ${COLUMNAS_LIQUIDACION} ${DESDE_LIQUIDACION} WHERE l.id = $1::uuid`,
      [id],
    );
    return fila && (sinNulos(fila) as LiquidacionDto);
  }

  /** Lee el estado de la liquidación bloqueando su fila hasta el final de la transacción. */
  bloquearLiquidacion(tx: Consulta, id: string): Promise<{ id: string; estado: string } | undefined> {
    return tx.fila<{ id: string; estado: string }>(
      'SELECT id, estado FROM liquidaciones WHERE id = $1::uuid FOR UPDATE',
      [id],
    );
  }

  /** Marca la liquidación como pagada y pasa a «pagada» las comisiones que incluye (salvo las anuladas). */
  async marcarPagada(tx: Consulta, id: string): Promise<void> {
    await tx.ejecutar(`UPDATE liquidaciones SET estado = 'pagada', pagada_en = now() WHERE id = $1::uuid`, [id]);
    await tx.ejecutar(
      `UPDATE comisiones SET estado = 'pagada' WHERE liquidacion_id = $1::uuid AND estado <> 'anulada'`,
      [id],
    );
  }

  /** Reglas de `comision_config` (el dominio decide cuál aplica con `resolverPorcentaje`). */
  reglas(): Promise<ReglaComision[]> {
    return this.db.filas<ReglaComision>(
      'SELECT alcance, aliado_id, categoria_id, tipo_operacion, porcentaje, activo FROM comision_config',
    );
  }
}
