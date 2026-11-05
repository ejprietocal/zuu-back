import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { Rol } from '../../common/types/rol.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike, sinNulos } from '../../common/utils/texto.js';
import type { UsuarioObjetivo } from './domain/usuarios.js';
import type { UsuarioAdminDto } from './dto/admin-respuestas.dto.js';

export interface FiltroUsuariosAdmin {
  q?: string;
  rol?: Rol;
  activo?: boolean;
}

type FilaUsuarioAdmin = Omit<UsuarioAdminDto, 'finca' | 'aliadoId' | 'aliadoNombre' | 'ultimoAcceso'> & {
  finca: string | null;
  aliadoId: string | null;
  aliadoNombre: string | null;
  ultimoAcceso: string | null;
};

/** Lista explícita de columnas: `password_hash` NO está y por eso nunca puede salir por la API. */
const COLUMNAS = `
  u.id, u.nombre, u.email, u.telefono, u.municipio_id, u.finca, u.activo, u.created_at AS creado_en, u.ultimo_acceso,
  ARRAY(SELECT r.codigo FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = u.id ORDER BY r.codigo) AS roles,
  a.id AS aliado_id, a.nombre AS aliado_nombre, m.nombre AS municipio_nombre, d.nombre AS departamento_nombre,
  CASE WHEN a.id IS NOT NULL
        AND EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = u.id AND r.codigo = 'vendedor')
       THEN (SELECT count(*) FROM pedidos pe WHERE pe.aliado_id = a.id)
       ELSE (SELECT count(*) FROM pedidos pe WHERE pe.comprador_id = u.id)
  END AS num_pedidos`;

const DESDE = `
  FROM usuarios u
  JOIN municipios m ON m.id = u.municipio_id
  JOIN departamentos d ON d.id = m.departamento_id
  LEFT JOIN aliados a ON a.usuario_id = u.id`;

const aUsuarioAdmin = (fila: FilaUsuarioAdmin): UsuarioAdminDto => sinNulos(fila) as UsuarioAdminDto;

@Injectable()
export class UsuariosAdminRepository {
  constructor(private readonly db: DatabaseService) {}

  async listar(
    filtro: FiltroUsuariosAdmin,
    ventana: VentanaPagina,
  ): Promise<{ usuarios: UsuarioAdminDto[]; total: number }> {
    const parametros: unknown[] = [];
    const p = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde = ['TRUE'];
    if (filtro.rol) {
      donde.push(
        `EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = u.id AND r.codigo = ${p(filtro.rol)})`,
      );
    }
    if (filtro.activo !== undefined) donde.push(`u.activo = ${p(filtro.activo)}`);
    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(concat_ws(' ', u.nombre, u.email, u.telefono, u.finca, a.nombre, m.nombre))) LIKE '%' || unaccent(lower(${p(escaparLike(filtro.q.trim()))})) || '%' ESCAPE '\\'`,
      );
    }
    const condicion = donde.join(' AND ');

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${DESDE} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { usuarios: [], total };

    const filas = await this.db.filas<FilaUsuarioAdmin>(
      `SELECT ${COLUMNAS} ${DESDE} WHERE ${condicion}
        ORDER BY unaccent(lower(u.nombre)), u.id
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { usuarios: filas.map(aUsuarioAdmin), total };
  }

  async buscar(id: string, ejecutor: Consulta = this.db): Promise<UsuarioAdminDto | undefined> {
    const fila = await ejecutor.fila<FilaUsuarioAdmin>(`SELECT ${COLUMNAS} ${DESDE} WHERE u.id = $1::uuid`, [id]);
    return fila && aUsuarioAdmin(fila);
  }

  /** Lee roles y tienda del usuario bloqueando su fila hasta el final de la transacción. */
  async bloquear(tx: Consulta, id: string): Promise<UsuarioObjetivo | undefined> {
    const fila = await tx.fila<{ id: string; roles: Rol[]; aliadoId: string | null }>(
      `SELECT u.id,
              ARRAY(SELECT r.codigo FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = u.id ORDER BY r.codigo) AS roles,
              (SELECT a.id FROM aliados a WHERE a.usuario_id = u.id) AS aliado_id
         FROM usuarios u WHERE u.id = $1::uuid FOR UPDATE OF u`,
      [id],
    );
    return fila && { id: fila.id, roles: fila.roles, ...(fila.aliadoId ? { aliadoId: fila.aliadoId } : {}) };
  }

  async cambiarActivo(tx: Consulta, id: string, activo: boolean): Promise<void> {
    await tx.ejecutar('UPDATE usuarios SET activo = $2 WHERE id = $1::uuid', [id, activo]);
  }

  /** Reemplaza todos los roles del usuario por uno solo. */
  async reemplazarRol(tx: Consulta, id: string, rol: Rol): Promise<void> {
    await tx.ejecutar('DELETE FROM usuarios_roles WHERE usuario_id = $1::uuid', [id]);
    await tx.ejecutar(
      'INSERT INTO usuarios_roles (usuario_id, rol_id) SELECT $1::uuid, r.id FROM roles r WHERE r.codigo = $2',
      [id, rol],
    );
  }
}
