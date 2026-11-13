import { Injectable } from '@nestjs/common';
import type { EstadoFichaProfesional } from '../../common/types/dominio.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { DatosDeCompletitud } from '../profesionales/domain/ficha.js';
import { armarAdmin, SIN_HIJOS, type FilaFicha } from '../profesionales/domain/mapeo.js';
import {
  COLUMNAS_FICHA,
  DESDE_FICHA,
  SQL_CONTACTOS_MES,
  SQL_ESTADO_FICHA,
  SQL_NOMBRE_ESPECIALIDAD,
  SQL_ROL_PROFESIONAL,
} from '../profesionales/profesionales.sql.js';
import { ProfesionalesRepository } from '../profesionales/profesionales.repository.js';
import type { ProfesionalAdminDto } from './dto/admin-respuestas.dto.js';

export interface FiltroProfesionalesAdmin {
  estado?: EstadoFichaProfesional;
  verificado?: boolean;
  activo?: boolean;
  q?: string;
}

/** Lo que `PATCH /admin/profesionales/:id` necesita saber de la ficha bloqueada. */
export interface FichaParaModerar extends DatosDeCompletitud {
  id: string;
  verificado: boolean;
  activo: boolean;
  fichaCompleta: boolean;
}

type FilaAdmin = FilaFicha & { contactosMes: number };

/** Moderación de fichas. Solo ve fichas cuyo usuario tiene HOY el rol `profesional` (las huérfanas no se listan). */
@Injectable()
export class ProfesionalesAdminRepository {
  constructor(
    private readonly db: DatabaseService,
    private readonly fichas: ProfesionalesRepository,
  ) {}

  private columnas(): string {
    return `${COLUMNAS_FICHA}, p.telefono, u.email, ${SQL_CONTACTOS_MES} AS contactos_mes`;
  }

  async listar(
    filtro: FiltroProfesionalesAdmin,
    ventana: VentanaPagina,
  ): Promise<{ fichas: ProfesionalAdminDto[]; total: number }> {
    const parametros: unknown[] = [];
    const par = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde = [SQL_ROL_PROFESIONAL];
    if (filtro.estado) donde.push(`${SQL_ESTADO_FICHA} = ${par(filtro.estado)}::text`);
    if (filtro.verificado !== undefined) donde.push(`p.verificado = ${par(filtro.verificado)}::boolean`);
    if (filtro.activo !== undefined) donde.push(`p.activo = ${par(filtro.activo)}::boolean`);
    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(concat_ws(' ', u.nombre, u.email, p.telefono, p.titulo, m.nombre, d.nombre, ${SQL_NOMBRE_ESPECIALIDAD}))) LIKE '%' || unaccent(lower(${par(escaparLike(filtro.q.trim()))}::text)) || '%' ESCAPE '\\'`,
      );
    }
    const condicion = donde.join(' AND ');

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${DESDE_FICHA} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { fichas: [], total };

    // en_revision primero (es lo que el administrador puede resolver), luego incompleta, publicada y desactivada
    const filas = await this.db.filas<FilaAdmin>(
      `SELECT ${this.columnas()} ${DESDE_FICHA} WHERE ${condicion}
        ORDER BY CASE WHEN NOT p.activo THEN 3 WHEN p.verificado THEN 2 WHEN p.ficha_completa THEN 0 ELSE 1 END,
                 p.updated_at DESC, p.id
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    const hijos = await this.fichas.hijosDe(filas.map((f) => f.id));
    return { fichas: filas.map((f) => armarAdmin(f, hijos.get(f.id) ?? SIN_HIJOS)), total };
  }

  /** Una ficha por su id, con el rol vigente (si el usuario ya no es profesional, `undefined`). */
  async buscar(id: string, ejecutor: Consulta = this.db): Promise<ProfesionalAdminDto | undefined> {
    const fila = await ejecutor.fila<FilaAdmin>(
      `SELECT ${this.columnas()} ${DESDE_FICHA} WHERE p.id = $1::uuid AND ${SQL_ROL_PROFESIONAL}`,
      [id],
    );
    if (!fila) return undefined;
    const hijos = await this.fichas.hijosDe([fila.id], ejecutor);
    return armarAdmin(fila, hijos.get(fila.id) ?? SIN_HIJOS);
  }

  /** Bloquea la ficha (solo ella: `FOR UPDATE OF p`) y trae lo necesario para decidir. */
  async bloquear(tx: Consulta, id: string): Promise<FichaParaModerar | undefined> {
    return tx.fila<FichaParaModerar>(
      `SELECT p.id, p.verificado, p.activo, p.ficha_completa, p.titulo, p.especialidad_codigo AS especialidad,
              p.descripcion, p.telefono, p.dias_atencion AS dias, p.modalidades,
              to_char(p.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(p.hora_fin, 'HH24:MI') AS hora_fin
         FROM profesionales p JOIN usuarios u ON u.id = p.usuario_id
        WHERE p.id = $1::uuid AND ${SQL_ROL_PROFESIONAL}
        FOR UPDATE OF p`,
      [id],
    );
  }

  /**
   * Aplica `verificado` y/o `activo` (los `undefined` no cambian). Verificar fija `verificado_en` (sin pisarlo si ya
   * estaba verificada); quitar la verificación lo borra.
   */
  async moderar(tx: Consulta, id: string, cambio: { verificado?: boolean; activo?: boolean }): Promise<void> {
    await tx.ejecutar(
      `UPDATE profesionales
          SET verificado = COALESCE($2::boolean, verificado),
              verificado_en = CASE WHEN $2::boolean IS NULL THEN verificado_en
                                   WHEN $2::boolean THEN COALESCE(verificado_en, now())
                                   ELSE NULL END,
              activo = COALESCE($3::boolean, activo)
        WHERE id = $1::uuid`,
      [id, cambio.verificado ?? null, cambio.activo ?? null],
    );
  }
}
