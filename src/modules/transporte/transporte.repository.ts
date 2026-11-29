import { Injectable } from '@nestjs/common';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { FilaDetalle, FilaGestion, FilaResumen, FilaSolicitud } from './domain/mapeo.js';
import type { PerfilEntrada, ZonaEntrada } from './domain/perfil.js';
import type { SolicitudFleteEntrada } from './domain/solicitud.js';
import type { EstadoPerfilTransporte, EstadoSolicitudFlete, TipoVehiculo } from './domain/vocabularios.js';
import {
  COLUMNAS_DETALLE,
  COLUMNAS_GESTION,
  COLUMNAS_RESUMEN,
  COLUMNAS_SOLICITUD,
  DESDE_SOLICITUD,
  DESDE_TRANSPORTADOR,
  ORDEN_DIRECTORIO,
  SQL_COMPLETO,
  SQL_CUENTA_VIGENTE,
  SQL_VISIBLE,
} from './transporte.sql.js';

/** Filtros de `GET /transporte/transportadores` ya validados. */
export interface FiltroDirectorio {
  departamentoId?: string;
  municipioId?: string;
  vehiculo?: TipoVehiculo;
  capacidadMinKg?: number;
}

export interface FiltroAdmin {
  q?: string;
  estado?: EstadoPerfilTransporte;
  verificado?: boolean;
  activo?: boolean;
}

export interface FiltroSolicitudesRepo {
  estado?: EstadoSolicitudFlete;
  /** Alcance: el dueño solo ve las suyas; el admin pasa el filtro opcional. */
  transportadorId?: string;
}

/** Estado de la cuenta del usuario, leído de la base (no del JWT). */
export interface CuentaTransportador {
  activo: boolean;
  esTransportador: boolean;
}

/** Llave de `pg_advisory_xact_lock` que serializa la creación de perfiles (un perfil por dueño, slug único). */
const LLAVE_CREACION = 7_340_180;

/** Condición SQL de cada estado derivado (mismo orden que `estadoDePerfil`). */
const SQL_ESTADO: Record<EstadoPerfilTransporte, string> = {
  desactivado: `NOT (t.activo AND ${SQL_CUENTA_VIGENTE})`,
  incompleto: `(t.activo AND ${SQL_CUENTA_VIGENTE} AND NOT ${SQL_COMPLETO})`,
  sin_membresia: `(t.activo AND ${SQL_CUENTA_VIGENTE} AND ${SQL_COMPLETO} AND NOT membresia_expone(t.usuario_id))`,
  visible: SQL_VISIBLE,
};

@Injectable()
export class TransporteRepository {
  constructor(private readonly db: DatabaseService) {}

  // ───────────── directorio público ─────────────

  async directorio(filtro: FiltroDirectorio, ventana: VentanaPagina): Promise<{ filas: FilaResumen[]; total: number }> {
    const parametros: unknown[] = [];
    const par = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde = [SQL_VISIBLE];
    if (filtro.departamentoId) {
      donde.push(
        `EXISTS (SELECT 1 FROM transportador_zonas zf WHERE zf.transportador_id = t.id AND zf.departamento_id = ${par(filtro.departamentoId)}::uuid)`,
      );
    }
    if (filtro.municipioId) {
      const m = par(filtro.municipioId);
      donde.push(
        `EXISTS (SELECT 1 FROM transportador_zonas zf JOIN municipios mf ON mf.id = ${m}::uuid
                  WHERE zf.transportador_id = t.id AND zf.departamento_id = mf.departamento_id
                    AND (zf.municipio_id IS NULL OR zf.municipio_id = mf.id))`,
      );
    }
    if (filtro.vehiculo) donde.push(`t.vehiculo = ${par(filtro.vehiculo)}::text`);
    if (filtro.capacidadMinKg) donde.push(`t.capacidad_kg >= ${par(filtro.capacidadMinKg)}::integer`);
    const condicion = donde.join(' AND ');

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${DESDE_TRANSPORTADOR} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { filas: [], total };
    const filas = await this.db.filas<FilaResumen>(
      `SELECT ${COLUMNAS_RESUMEN} ${DESDE_TRANSPORTADOR}
        WHERE ${condicion}
        ORDER BY ${ORDEN_DIRECTORIO}
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { filas, total };
  }

  /** Perfil público de un transportador VISIBLE por su slug. */
  detallePublico(slug: string): Promise<FilaDetalle | undefined> {
    return this.db.fila<FilaDetalle>(
      `SELECT ${COLUMNAS_DETALLE} ${DESDE_TRANSPORTADOR} WHERE t.slug = $1::text AND ${SQL_VISIBLE}`,
      [slug],
    );
  }

  /** Id de un transportador visible por su slug (para recibir solicitudes). */
  async idVisiblePorSlug(slug: string): Promise<string | undefined> {
    const fila = await this.db.fila<{ id: string }>(
      `SELECT t.id ${DESDE_TRANSPORTADOR} WHERE t.slug = $1::text AND ${SQL_VISIBLE}`,
      [slug],
    );
    return fila?.id;
  }

  // ───────────── gestión (dueño y admin) ─────────────

  gestionPorId(id: string, ejecutor: Consulta = this.db): Promise<FilaGestion | undefined> {
    return ejecutor.fila<FilaGestion>(`SELECT ${COLUMNAS_GESTION} ${DESDE_TRANSPORTADOR} WHERE t.id = $1::uuid`, [id]);
  }

  async idPorUsuario(usuarioId: string, ejecutor: Consulta = this.db): Promise<string | undefined> {
    const fila = await ejecutor.fila<{ id: string }>('SELECT id FROM transportadores WHERE usuario_id = $1::uuid', [
      usuarioId,
    ]);
    return fila?.id;
  }

  cuentaTransportador(usuarioId: string, ejecutor: Consulta = this.db): Promise<CuentaTransportador | undefined> {
    return ejecutor.fila<CuentaTransportador>(
      `SELECT u.activo,
              EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                       WHERE ur.usuario_id = u.id AND r.codigo = 'transportador') AS es_transportador
         FROM usuarios u
        WHERE u.id = $1::uuid`,
      [usuarioId],
    );
  }

  /**
   * Garantiza que el usuario tenga perfil: si no, lo crea vacío con el nombre de su negocio (`usuarios.finca`, o
   * «Transportes {nombre}»), su municipio y su teléfono (y su WhatsApp si el teléfono es un celular). El slug lo pone el
   * trigger de la 0008. Idempotente y a prueba de carreras (candado + verificación). Devuelve su id.
   */
  async asegurarParaUsuario(tx: Consulta, usuarioId: string, whatsapp: (telefono: string) => string | null): Promise<string | undefined> {
    await tx.fila('SELECT pg_advisory_xact_lock($1::bigint)', [LLAVE_CREACION]);
    const existente = await this.idPorUsuario(usuarioId, tx);
    if (existente) return existente;
    const u = await tx.fila<{ nombre: string; finca: string | null; municipioId: string; telefono: string }>(
      'SELECT nombre, finca, municipio_id, telefono FROM usuarios WHERE id = $1::uuid',
      [usuarioId],
    );
    if (!u) return undefined;
    const nombre = (u.finca?.trim() || `Transportes ${u.nombre.trim()}`).slice(0, 80);
    const telefono = u.telefono.trim();
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO transportadores (usuario_id, nombre_comercial, municipio_base_id, telefono, whatsapp)
       VALUES ($1::uuid, $2::text, $3::uuid, $4::text, $5::text) RETURNING id`,
      [
        usuarioId,
        nombre,
        u.municipioId,
        telefono.length >= 7 && telefono.length <= 20 ? telefono : null,
        telefono ? whatsapp(telefono) : null,
      ],
    );
    return fila?.id;
  }

  /** Bloquea el perfil hasta el fin de la transacción. */
  bloquear(tx: Consulta, id: string): Promise<{ id: string; verificado: boolean } | undefined> {
    return tx.fila('SELECT id, verificado FROM transportadores WHERE id = $1::uuid FOR UPDATE', [id]);
  }

  async municipioExiste(id: string, ejecutor: Consulta = this.db): Promise<boolean> {
    return !!(await ejecutor.fila('SELECT 1 AS si FROM municipios WHERE id = $1::uuid', [id]));
  }

  /** Departamento de cada municipio pedido (los que no existen no vuelven). */
  async departamentosDeMunicipios(ids: string[], ejecutor: Consulta = this.db): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const filas = await ejecutor.filas<{ id: string; departamentoId: string }>(
      'SELECT id, departamento_id FROM municipios WHERE id = ANY($1::uuid[])',
      [ids],
    );
    return new Map(filas.map((f) => [f.id, f.departamentoId]));
  }

  async departamentosExistentes(ids: string[], ejecutor: Consulta = this.db): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const filas = await ejecutor.filas<{ id: string }>('SELECT id FROM departamentos WHERE id = ANY($1::uuid[])', [ids]);
    return new Set(filas.map((f) => f.id));
  }

  /** Reemplazo total de los campos editables y de las zonas (nunca toca `activo`, `verificado`, `slug` ni el dueño). */
  async guardarPerfil(tx: Consulta, id: string, p: PerfilEntrada): Promise<void> {
    await tx.ejecutar(
      `UPDATE transportadores
          SET nombre_comercial = $2::text, vehiculo = $3::text, tipo_vehiculo = $4::text, capacidad_kg = $5::integer,
              placa = $6::text, municipio_base_id = $7::uuid, telefono = $8::text, whatsapp = $9::text, foto = $10::text,
              descripcion = $11::text
        WHERE id = $1::uuid`,
      [
        id,
        p.nombre,
        p.vehiculo,
        p.vehiculoDetalle,
        p.capacidadKg,
        p.placa,
        p.municipioBaseId,
        p.telefono,
        p.whatsapp,
        p.foto,
        p.descripcion,
      ],
    );
    await this.reemplazarZonas(tx, id, p.zonas);
  }

  private async reemplazarZonas(tx: Consulta, id: string, zonas: ZonaEntrada[]): Promise<void> {
    await tx.ejecutar('DELETE FROM transportador_zonas WHERE transportador_id = $1::uuid', [id]);
    if (!zonas.length) return;
    await tx.ejecutar(
      `INSERT INTO transportador_zonas (transportador_id, departamento_id, municipio_id)
       SELECT $1::uuid, z.departamento_id, z.municipio_id
         FROM unnest($2::uuid[], $3::uuid[]) AS z(departamento_id, municipio_id)`,
      [id, zonas.map((z) => z.departamentoId), zonas.map((z) => z.municipioId)],
    );
  }

  /** Verificar (con fecha) y activar o desactivar. */
  async controlar(tx: Consulta, id: string, c: { verificado?: boolean; activo?: boolean }): Promise<void> {
    await tx.ejecutar(
      `UPDATE transportadores
          SET verificado = COALESCE($2::boolean, verificado),
              verificado_en = CASE WHEN $2::boolean IS NULL THEN verificado_en
                                   WHEN $2::boolean THEN COALESCE(verificado_en, now())
                                   ELSE NULL END,
              activo = COALESCE($3::boolean, activo)
        WHERE id = $1::uuid`,
      [id, c.verificado ?? null, c.activo ?? null],
    );
  }

  async listarAdmin(filtro: FiltroAdmin, ventana: VentanaPagina): Promise<{ filas: FilaGestion[]; total: number }> {
    const parametros: unknown[] = [];
    const par = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde: string[] = [];
    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(concat_ws(' ', t.nombre_comercial, u.nombre, u.email, mb.nombre))) LIKE '%' || unaccent(lower(${par(escaparLike(filtro.q.trim()))}::text)) || '%' ESCAPE '\\'`,
      );
    }
    if (filtro.estado) donde.push(SQL_ESTADO[filtro.estado]);
    if (filtro.verificado !== undefined) donde.push(`t.verificado = ${par(filtro.verificado)}::boolean`);
    if (filtro.activo !== undefined) donde.push(`t.activo = ${par(filtro.activo)}::boolean`);
    const condicion = donde.length ? donde.join(' AND ') : 'true';

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${DESDE_TRANSPORTADOR} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { filas: [], total };
    // Primero lo que espera al admin: completos sin verificar; luego por nombre.
    const filas = await this.db.filas<FilaGestion>(
      `SELECT ${COLUMNAS_GESTION} ${DESDE_TRANSPORTADOR}
        WHERE ${condicion}
        ORDER BY (${SQL_COMPLETO} AND NOT t.verificado) DESC, unaccent(lower(t.nombre_comercial)), t.id
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { filas, total };
  }

  // ───────────── solicitudes de flete ─────────────

  async insertarSolicitud(transportadorId: string, s: SolicitudFleteEntrada): Promise<void> {
    await this.db.ejecutar(
      `INSERT INTO flete_solicitudes (transportador_id, nombre, telefono, origen_municipio_id, destino_municipio_id, fecha,
                                     tipo_carga, peso_kg, notas, acepta_datos)
       VALUES ($1::uuid, $2::text, $3::text, $4::uuid, $5::uuid, $6::date, $7::text, $8::integer, $9::text, true)`,
      [
        transportadorId,
        s.nombre,
        s.telefono,
        s.origenMunicipioId,
        s.destinoMunicipioId,
        s.fecha,
        s.tipoCarga,
        s.pesoKg,
        s.notas,
      ],
    );
  }

  async listarSolicitudes(
    filtro: FiltroSolicitudesRepo,
    ventana: VentanaPagina,
  ): Promise<{ filas: FilaSolicitud[]; total: number }> {
    const parametros: unknown[] = [];
    const par = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde: string[] = [];
    if (filtro.transportadorId) donde.push(`s.transportador_id = ${par(filtro.transportadorId)}::uuid`);
    if (filtro.estado) donde.push(`s.estado = ${par(filtro.estado)}::text`);
    const condicion = donde.length ? donde.join(' AND ') : 'true';

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total FROM flete_solicitudes s WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { filas: [], total };
    const filas = await this.db.filas<FilaSolicitud>(
      `SELECT ${COLUMNAS_SOLICITUD} ${DESDE_SOLICITUD}
        WHERE ${condicion}
        ORDER BY s.created_at DESC, s.id
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { filas, total };
  }

  solicitudPorId(id: string): Promise<FilaSolicitud | undefined> {
    return this.db.fila<FilaSolicitud>(`SELECT ${COLUMNAS_SOLICITUD} ${DESDE_SOLICITUD} WHERE s.id = $1::uuid`, [id]);
  }

  bloquearSolicitud(tx: Consulta, id: string): Promise<{ id: string; transportadorId: string } | undefined> {
    return tx.fila('SELECT id, transportador_id FROM flete_solicitudes WHERE id = $1::uuid FOR UPDATE', [id]);
  }

  /** Aplica `estado` y/o `notaInterna`. `atendida_en` se fija al salir de `nueva` (sin pisarlo) y se limpia al volver. */
  async actualizarSolicitud(
    tx: Consulta,
    id: string,
    cambio: { estado?: EstadoSolicitudFlete; notaInterna?: string },
  ): Promise<void> {
    await tx.ejecutar(
      `UPDATE flete_solicitudes
          SET estado = COALESCE($2::text, estado),
              nota_interna = COALESCE($3::text, nota_interna),
              atendida_en = CASE WHEN $2::text IS NULL THEN atendida_en
                                 WHEN $2::text = 'nueva' THEN NULL
                                 ELSE COALESCE(atendida_en, now()) END
        WHERE id = $1::uuid`,
      [id, cambio.estado ?? null, cambio.notaInterna ?? null],
    );
  }
}
