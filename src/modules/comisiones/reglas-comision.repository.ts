import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { sinNulos } from '../../common/utils/texto.js';
import type { ReglaExistente, ReglaNormalizada } from './domain/reglas.js';
import type { ReglaComisionDto } from './dto/comision.dto.js';

/** Clave del bloqueo consultivo que serializa las ediciones de la configuración (la tabla es pequeña y se edita poco). */
const CLAVE_BLOQUEO_CONFIG = 7_340_002;

const COLUMNAS = `id, alcance, aliado_id, categoria_id, tipo_operacion, porcentaje, activo, updated_at AS actualizado_en`;

type FilaRegla = Omit<ReglaComisionDto, 'aliadoId' | 'categoriaId' | 'tipoOperacion'> & {
  aliadoId: string | null;
  categoriaId: string | null;
  tipoOperacion: ReglaComisionDto['tipoOperacion'] | null;
};

const aRegla = (fila: FilaRegla): ReglaComisionDto => sinNulos(fila) as ReglaComisionDto;

/** Acceso a `comision_config`: todas las reglas, activas e inactivas. */
@Injectable()
export class ReglasComisionRepository {
  constructor(private readonly db: DatabaseService) {}

  /** Todas las reglas: las más generales primero (global, operación, categoría, aliado) y, dentro, por antigüedad. */
  async todas(ejecutor: Consulta = this.db): Promise<ReglaComisionDto[]> {
    const filas = await ejecutor.filas<FilaRegla>(
      `SELECT ${COLUMNAS} FROM comision_config
        ORDER BY CASE alcance WHEN 'global' THEN 0 WHEN 'operacion' THEN 1 WHEN 'categoria' THEN 2 ELSE 3 END, created_at, id`,
    );
    return filas.map(aRegla);
  }

  /** Bloquea la configuración hasta el final de la transacción: dos ediciones simultáneas no se pisan. */
  async bloquear(tx: Consulta): Promise<void> {
    await tx.ejecutar('SELECT pg_advisory_xact_lock($1)', [CLAVE_BLOQUEO_CONFIG]);
  }

  /** Las reglas en la forma que usa el dominio para comparar. */
  async existentes(tx: Consulta): Promise<ReglaExistente[]> {
    const reglas = await this.todas(tx);
    return reglas.map((r) => ({
      id: r.id,
      alcance: r.alcance,
      aliadoId: r.aliadoId ?? null,
      categoriaId: r.categoriaId ?? null,
      tipoOperacion: r.tipoOperacion ?? null,
      porcentaje: r.porcentaje,
      activo: r.activo,
    }));
  }

  async existeAliado(tx: Consulta, id: string): Promise<boolean> {
    return !!(await tx.fila('SELECT 1 FROM aliados WHERE id = $1::uuid', [id]));
  }

  async existeCategoria(tx: Consulta, id: string): Promise<boolean> {
    return !!(await tx.fila('SELECT 1 FROM categorias WHERE id = $1::uuid', [id]));
  }

  async insertar(tx: Consulta, r: ReglaNormalizada): Promise<ReglaComisionDto> {
    const fila = await tx.fila<FilaRegla>(
      `INSERT INTO comision_config (alcance, aliado_id, categoria_id, tipo_operacion, porcentaje, activo)
       VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6) RETURNING ${COLUMNAS}`,
      [r.alcance, r.aliadoId, r.categoriaId, r.tipoOperacion, r.porcentaje, r.activo],
    );
    if (!fila) throw new Error('El INSERT de la regla no devolvió fila.');
    return aRegla(fila);
  }

  async actualizar(tx: Consulta, id: string, r: ReglaNormalizada): Promise<ReglaComisionDto> {
    const fila = await tx.fila<FilaRegla>(
      `UPDATE comision_config
          SET alcance = $2, aliado_id = $3::uuid, categoria_id = $4::uuid, tipo_operacion = $5, porcentaje = $6, activo = $7
        WHERE id = $1::uuid RETURNING ${COLUMNAS}`,
      [id, r.alcance, r.aliadoId, r.categoriaId, r.tipoOperacion, r.porcentaje, r.activo],
    );
    if (!fila) throw new Error('El UPDATE de la regla no devolvió fila.');
    return aRegla(fila);
  }
}
