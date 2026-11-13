import { Injectable } from '@nestjs/common';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { DatosDeCompletitud, EstablecimientoEntrada } from './domain/establecimiento.js';
import { siguienteSlug, slugDeNombre } from './domain/establecimiento.js';
import type { ExperienciaEntrada } from './domain/experiencia.js';
import type {
  FilaAdmin,
  FilaDetalle,
  FilaExperiencia,
  FilaGestion,
  FilaResumen,
  FilaSolicitud,
} from './domain/mapeo.js';
import type { SolicitudEntrada } from './domain/solicitud.js';
import type {
  CategoriaExperiencia,
  EstadoDestinoAdmin,
  EstadoEstablecimiento,
  EstadoSolicitud,
  EventoEstablecimiento,
  OrdenCatalogo,
  PlanEstablecimiento,
  TipoEstablecimiento,
} from './domain/vocabularios.js';
import {
  COLUMNAS_DETALLE,
  COLUMNAS_EXPERIENCIA,
  COLUMNAS_GESTION,
  COLUMNAS_RESUMEN,
  COLUMNAS_SOLICITUD,
  DESDE_ESTABLECIMIENTO,
  DESDE_SOLICITUD,
  JOIN_ALIADO_GESTION,
  JOIN_ALIADO_PUBLICO,
  JOIN_PRECIO_DESDE,
  JOIN_PROPIETARIO,
  ORDEN_RELEVANCIA,
  sqlEventos30d,
} from './experiencias.sql.js';

/** Filtros de `GET /experiencias/establecimientos` ya validados. */
export interface FiltroCatalogo {
  q?: string;
  departamentoId?: string;
  municipioId?: string;
  tipo?: TipoEstablecimiento;
  categoria?: CategoriaExperiencia;
  destacado?: boolean;
  orden?: OrdenCatalogo;
}

export interface FiltroAdmin {
  q?: string;
  estado?: EstadoEstablecimiento;
  tipo?: TipoEstablecimiento;
  plan?: PlanEstablecimiento;
  verificado?: boolean;
  destacado?: boolean;
  departamentoId?: string;
  sinPropietario?: boolean;
}

export interface FiltroSolicitudesRepo {
  estado?: EstadoSolicitud;
  experienciaId?: string;
  /** Alcance: el dueño solo ve las de su establecimiento; el admin pasa el filtro opcional. */
  establecimientoId?: string;
}

/** Estado de la cuenta del usuario, leído de la base (no del JWT). */
export interface CuentaAnfitrion {
  activo: boolean;
  esAnfitrion: boolean;
}

/** Lo que el servicio necesita de un establecimiento para decidir (con `estado` y cuántas experiencias activas tiene). */
export interface BaseDeCompletitud extends DatosDeCompletitud {
  id: string;
  estado: EstadoEstablecimiento;
  usuarioId: string | null;
  aliadoId: string | null;
  verificado: boolean;
}

export interface ControlRepo {
  estado?: EstadoDestinoAdmin;
  motivo?: string;
  verificado?: boolean;
  destacado?: boolean;
  plan?: PlanEstablecimiento;
  aliadoId?: string | null;
  usuarioId?: string | null;
}

export interface FilaResumenAnfitrion {
  estado: EstadoEstablecimiento;
  motivoSuspension: string | null;
  vistas30d: number;
  whatsapp30d: number;
  telefono30d: number;
  solicitudes30d: number;
  solicitudesNuevas: number;
  experienciasActivas: number;
}

export interface DatosEstablecimientoBase {
  usuarioId: string | null;
  nombre: string;
  tipo: TipoEstablecimiento;
  municipioId: string;
  telefono: string | null;
}

/** Llave de `pg_advisory_xact_lock` que serializa la creación de establecimientos (slug único y un establecimiento por dueño). */
const LLAVE_CREACION = 7_340_120;

/** SQL de búsqueda sin tildes ni mayúsculas sobre un texto armado con `concat_ws`. */
const coincide = (texto: string, parametro: string): string =>
  `unaccent(lower(${texto})) LIKE '%' || unaccent(lower(${parametro}::text)) || '%' ESCAPE '\\'`;

@Injectable()
export class ExperienciasRepository {
  constructor(private readonly db: DatabaseService) {}

  // ───────────── catálogo público (X1) ─────────────

  async catalogo(filtro: FiltroCatalogo, ventana: VentanaPagina): Promise<{ filas: FilaResumen[]; total: number }> {
    const parametros: unknown[] = [];
    const par = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde = [`est.estado = 'publicado'`];
    if (filtro.departamentoId) donde.push(`m.departamento_id = ${par(filtro.departamentoId)}::uuid`);
    if (filtro.municipioId) donde.push(`est.municipio_id = ${par(filtro.municipioId)}::uuid`);
    if (filtro.tipo) donde.push(`est.tipo = ${par(filtro.tipo)}::text`);
    if (filtro.categoria) {
      donde.push(
        `EXISTS (SELECT 1 FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa AND e.categoria = ${par(filtro.categoria)}::text)`,
      );
    }
    if (filtro.destacado) donde.push('est.destacado');
    if (filtro.q?.trim()) {
      donde.push(
        coincide(
          `concat_ws(' ', est.nombre, est.resumen, m.nombre, d.nombre, (SELECT string_agg(e.titulo, ' ') FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa))`,
          par(escaparLike(filtro.q.trim())),
        ),
      );
    }
    const condicion = donde.join(' AND ');

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${DESDE_ESTABLECIMIENTO} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { filas: [], total };

    const orden =
      filtro.orden === 'precio_asc'
        ? `pr.precio ASC NULLS LAST, ${ORDEN_RELEVANCIA}`
        : filtro.orden === 'recientes'
          ? 'est.created_at DESC, est.id'
          : ORDEN_RELEVANCIA;
    const filas = await this.db.filas<FilaResumen>(
      `SELECT ${COLUMNAS_RESUMEN} ${DESDE_ESTABLECIMIENTO} ${JOIN_PRECIO_DESDE}
        WHERE ${condicion}
        ORDER BY ${orden}
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { filas, total };
  }

  /** Perfil público de un establecimiento PUBLICADO por su slug. */
  detallePublico(slug: string, ejecutor: Consulta = this.db): Promise<FilaDetalle | undefined> {
    return ejecutor.fila<FilaDetalle>(
      `SELECT ${COLUMNAS_DETALLE} ${DESDE_ESTABLECIMIENTO} ${JOIN_PRECIO_DESDE} ${JOIN_ALIADO_PUBLICO}
        WHERE est.slug = $1::text AND est.estado = 'publicado'`,
      [slug],
    );
  }

  /** Id de un establecimiento publicado por su slug (para solicitudes y eventos). */
  async idPublicadoPorSlug(slug: string, ejecutor: Consulta = this.db): Promise<string | undefined> {
    const fila = await ejecutor.fila<{ id: string }>(
      `SELECT id FROM establecimientos WHERE slug = $1::text AND estado = 'publicado'`,
      [slug],
    );
    return fila?.id;
  }

  // ───────────── lectura de gestión (dueño y admin) ─────────────

  gestionPorId(id: string, ejecutor: Consulta = this.db): Promise<FilaGestion | undefined> {
    return ejecutor.fila<FilaGestion>(
      `SELECT ${COLUMNAS_GESTION} ${DESDE_ESTABLECIMIENTO} ${JOIN_PRECIO_DESDE} ${JOIN_ALIADO_GESTION} ${JOIN_PROPIETARIO}
        WHERE est.id = $1::uuid`,
      [id],
    );
  }

  /** Id del establecimiento de un usuario (un dueño tiene uno). */
  async idPorUsuario(usuarioId: string, ejecutor: Consulta = this.db): Promise<string | undefined> {
    const fila = await ejecutor.fila<{ id: string }>('SELECT id FROM establecimientos WHERE usuario_id = $1::uuid', [
      usuarioId,
    ]);
    return fila?.id;
  }

  /** Estado actual de la cuenta. Con `bloquear`, `FOR SHARE`: una baja de rol o desactivación concurrente espera. */
  cuentaAnfitrion(
    usuarioId: string,
    ejecutor: Consulta = this.db,
    bloquear = false,
  ): Promise<CuentaAnfitrion | undefined> {
    return ejecutor.fila<CuentaAnfitrion>(
      `SELECT u.activo,
              EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                       WHERE ur.usuario_id = u.id AND r.codigo = 'anfitrion') AS es_anfitrion
         FROM usuarios u
        WHERE u.id = $1::uuid
        ${bloquear ? 'FOR SHARE OF u' : ''}`,
      [usuarioId],
    );
  }

  /**
   * Datos para decidir la completitud, con el establecimiento bloqueado (`FOR UPDATE`) hasta el fin de la transacción.
   * `experienciasActivas` se cuenta en la misma sentencia.
   */
  bloquear(tx: Consulta, id: string): Promise<BaseDeCompletitud | undefined> {
    return tx.fila<BaseDeCompletitud>(
      `SELECT est.id, est.tipo, est.resumen, est.descripcion, est.telefono, est.whatsapp, est.condiciones,
              est.bioseguridad, est.estado, est.usuario_id, est.aliado_id, est.verificado,
              (SELECT count(*) FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa) AS experiencias_activas
         FROM establecimientos est
        WHERE est.id = $1::uuid
        FOR UPDATE OF est`,
      [id],
    );
  }

  /** Lo mismo que `bloquear`, sin bloqueo (para recalcular la completitud tras un cambio dentro de la transacción). */
  datosDeCompletitud(id: string, ejecutor: Consulta): Promise<BaseDeCompletitud | undefined> {
    return ejecutor.fila<BaseDeCompletitud>(
      `SELECT est.id, est.tipo, est.resumen, est.descripcion, est.telefono, est.whatsapp, est.condiciones,
              est.bioseguridad, est.estado, est.usuario_id, est.aliado_id, est.verificado,
              (SELECT count(*) FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa) AS experiencias_activas
         FROM establecimientos est
        WHERE est.id = $1::uuid`,
      [id],
    );
  }

  // ───────────── creación y edición del establecimiento ─────────────

  /** El primer slug libre para `nombre`, con la creación serializada (no hay dos establecimientos con el mismo slug). */
  private async slugLibre(tx: Consulta, nombre: string): Promise<string> {
    const base = slugDeNombre(nombre);
    const existentes = await tx.filas<{ slug: string }>(
      `SELECT slug FROM establecimientos WHERE slug = $1::text OR slug LIKE $2::text ESCAPE '\\'`,
      [base, `${escaparLike(base)}-%`],
    );
    return siguienteSlug(base, new Set(existentes.map((f) => f.slug)));
  }

  /** Toma el candado que serializa las altas de establecimientos hasta el fin de la transacción. */
  private async bloquearCreacion(tx: Consulta): Promise<void> {
    await tx.fila('SELECT pg_advisory_xact_lock($1::bigint)', [LLAVE_CREACION]);
  }

  /**
   * Crea un establecimiento mínimo (en `pendiente`) con nombre, tipo, municipio y teléfono. Sirve al registro de un
   * anfitrión (E1), al cambio de rol del admin (E2) y a `GET /anfitrion/establecimiento`.
   */
  async crearBase(tx: Consulta, datos: DatosEstablecimientoBase): Promise<string> {
    await this.bloquearCreacion(tx);
    const slug = await this.slugLibre(tx, datos.nombre);
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO establecimientos (usuario_id, slug, nombre, tipo, municipio_id, telefono)
       VALUES ($1::uuid, $2::text, $3::text, $4::text, $5::uuid, $6::text) RETURNING id`,
      [datos.usuarioId, slug, datos.nombre, datos.tipo, datos.municipioId, datos.telefono],
    );
    if (!fila) throw new Error('El INSERT de establecimiento no devolvió id.');
    return fila.id;
  }

  /**
   * Garantiza que el usuario tenga establecimiento: si no, lo crea vacío en `pendiente` con «Establecimiento de {nombre}»,
   * su municipio y su teléfono. Idempotente y a prueba de carreras (candado + verificación). Devuelve su id.
   */
  async asegurarParaUsuario(tx: Consulta, usuarioId: string): Promise<string | undefined> {
    await this.bloquearCreacion(tx);
    const existente = await this.idPorUsuario(usuarioId, tx);
    if (existente) return existente;
    const usuario = await tx.fila<{ nombre: string; municipioId: string; telefono: string }>(
      'SELECT nombre, municipio_id, telefono FROM usuarios WHERE id = $1::uuid',
      [usuarioId],
    );
    if (!usuario) return undefined;
    return this.crearBase(tx, {
      usuarioId,
      nombre: `Establecimiento de ${usuario.nombre}`.slice(0, 80),
      tipo: 'finca_productiva',
      municipioId: usuario.municipioId,
      telefono: usuario.telefono.trim() || null,
    });
  }

  /** Crea un establecimiento COMPLETO desde el formulario del admin (M3): `pendiente` y sin dueño. */
  async crearDesdeFormulario(tx: Consulta, e: EstablecimientoEntrada): Promise<string> {
    await this.bloquearCreacion(tx);
    const slug = await this.slugLibre(tx, e.nombre);
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO establecimientos (slug, nombre, tipo, resumen, descripcion, municipio_id, direccion, lat, lng, telefono,
                                    whatsapp, email_contacto, sitio_web, instagram, horario_atencion, servicios, imagen,
                                    galeria, condiciones, bioseguridad)
       VALUES ($1::text, $2::text, $3::text, $4::text, $5::text, $6::uuid, $7::text, $8::numeric, $9::numeric, $10::text,
               $11::text, $12::text, $13::text, $14::text, $15::text, $16::text[], $17::text, $18::text[], $19::text, $20::text)
       RETURNING id`,
      [
        slug,
        e.nombre,
        e.tipo,
        e.resumen,
        e.descripcion,
        e.municipioId,
        e.direccion,
        e.lat,
        e.lng,
        e.telefono,
        e.whatsapp,
        e.emailContacto,
        e.sitioWeb,
        e.instagram,
        e.horarioAtencion,
        e.servicios,
        e.imagen,
        e.galeria,
        e.condiciones,
        e.bioseguridad,
      ],
    );
    if (!fila) throw new Error('El INSERT de establecimiento no devolvió id.');
    return fila.id;
  }

  /** Reemplazo total de los campos editables (no toca estado, plan, verificado, destacado, tienda ni dueño). */
  async actualizar(tx: Consulta, id: string, e: EstablecimientoEntrada): Promise<void> {
    await tx.ejecutar(
      `UPDATE establecimientos
          SET nombre = $2::text, tipo = $3::text, resumen = $4::text, descripcion = $5::text, municipio_id = $6::uuid,
              direccion = $7::text, lat = $8::numeric, lng = $9::numeric, telefono = $10::text, whatsapp = $11::text,
              email_contacto = $12::text, sitio_web = $13::text, instagram = $14::text, horario_atencion = $15::text,
              servicios = $16::text[], imagen = $17::text, galeria = $18::text[], condiciones = $19::text,
              bioseguridad = $20::text
        WHERE id = $1::uuid`,
      [
        id,
        e.nombre,
        e.tipo,
        e.resumen,
        e.descripcion,
        e.municipioId,
        e.direccion,
        e.lat,
        e.lng,
        e.telefono,
        e.whatsapp,
        e.emailContacto,
        e.sitioWeb,
        e.instagram,
        e.horarioAtencion,
        e.servicios,
        e.imagen,
        e.galeria,
        e.condiciones,
        e.bioseguridad,
      ],
    );
  }

  /** Controles del admin: solo se tocan las claves presentes. Verificar fija `verificado_en` (sin pisarlo si ya estaba). */
  async controlar(tx: Consulta, id: string, c: ControlRepo): Promise<void> {
    const sets: string[] = [];
    const parametros: unknown[] = [id];
    const par = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    if (c.estado !== undefined) {
      sets.push(`estado = ${par(c.estado)}::text`);
      sets.push(`motivo_suspension = ${c.estado === 'suspendido' ? `${par(c.motivo)}::text` : 'NULL'}`);
    }
    if (c.verificado !== undefined) {
      const v = par(c.verificado);
      sets.push(`verificado = ${v}::boolean`);
      sets.push(`verificado_en = CASE WHEN ${v}::boolean THEN COALESCE(verificado_en, now()) ELSE NULL END`);
    }
    if (c.destacado !== undefined) sets.push(`destacado = ${par(c.destacado)}::boolean`);
    if (c.plan !== undefined) sets.push(`plan = ${par(c.plan)}::text`);
    if (c.aliadoId !== undefined) sets.push(`aliado_id = ${par(c.aliadoId)}::uuid`);
    if (c.usuarioId !== undefined) sets.push(`usuario_id = ${par(c.usuarioId)}::uuid`);
    if (sets.length === 0) return;
    await tx.ejecutar(`UPDATE establecimientos SET ${sets.join(', ')} WHERE id = $1::uuid`, parametros);
  }

  async municipioExiste(id: string, ejecutor: Consulta = this.db): Promise<boolean> {
    return !!(await ejecutor.fila('SELECT 1 FROM municipios WHERE id = $1::uuid', [id]));
  }

  async aliadoAprobado(id: string, ejecutor: Consulta = this.db): Promise<boolean> {
    return !!(await ejecutor.fila(`SELECT 1 FROM aliados WHERE id = $1::uuid AND estado = 'aprobado'`, [id]));
  }

  /** Para validar un dueño nuevo: ¿existe, está activo, tiene el rol y ya administra otro establecimiento? */
  usuarioComoPropietario(
    usuarioId: string,
    establecimientoId: string,
    ejecutor: Consulta,
  ): Promise<{ activo: boolean; esAnfitrion: boolean; ocupado: boolean } | undefined> {
    return ejecutor.fila(
      `SELECT u.activo,
              EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                       WHERE ur.usuario_id = u.id AND r.codigo = 'anfitrion') AS es_anfitrion,
              EXISTS (SELECT 1 FROM establecimientos o WHERE o.usuario_id = u.id AND o.id <> $2::uuid) AS ocupado
         FROM usuarios u
        WHERE u.id = $1::uuid
        FOR SHARE OF u`,
      [usuarioId, establecimientoId],
    );
  }

  // ───────────── lista del admin (M1) ─────────────

  async listarAdmin(filtro: FiltroAdmin, ventana: VentanaPagina): Promise<{ filas: FilaAdmin[]; total: number }> {
    const parametros: unknown[] = [];
    const par = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde: string[] = [];
    if (filtro.estado) donde.push(`est.estado = ${par(filtro.estado)}::text`);
    if (filtro.tipo) donde.push(`est.tipo = ${par(filtro.tipo)}::text`);
    if (filtro.plan) donde.push(`est.plan = ${par(filtro.plan)}::text`);
    if (filtro.verificado !== undefined) donde.push(`est.verificado = ${par(filtro.verificado)}::boolean`);
    if (filtro.destacado !== undefined) donde.push(`est.destacado = ${par(filtro.destacado)}::boolean`);
    if (filtro.departamentoId) donde.push(`m.departamento_id = ${par(filtro.departamentoId)}::uuid`);
    if (filtro.sinPropietario) donde.push('est.usuario_id IS NULL');
    if (filtro.q?.trim()) {
      donde.push(
        coincide(
          `concat_ws(' ', est.nombre, m.nombre, d.nombre, u.nombre, u.email, est.telefono, est.whatsapp)`,
          par(escaparLike(filtro.q.trim())),
        ),
      );
    }
    const condicion = donde.length ? donde.join(' AND ') : 'true';

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${DESDE_ESTABLECIMIENTO} ${JOIN_PROPIETARIO} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { filas: [], total };

    // Primero lo que el admin puede resolver (pendientes), luego publicados y suspendidos; dentro, lo más reciente.
    const filas = await this.db.filas<FilaAdmin>(
      `SELECT ${COLUMNAS_RESUMEN}, est.estado, est.motivo_suspension,
              u.id AS propietario_id, u.nombre AS propietario_nombre, u.email AS propietario_email,
              (SELECT count(*) FROM experiencia_solicitudes s WHERE s.establecimiento_id = est.id AND s.estado = 'nueva') AS solicitudes_nuevas,
              est.created_at AS creado_en
         ${DESDE_ESTABLECIMIENTO} ${JOIN_PRECIO_DESDE} ${JOIN_PROPIETARIO}
        WHERE ${condicion}
        ORDER BY CASE est.estado WHEN 'pendiente' THEN 0 WHEN 'publicado' THEN 1 ELSE 2 END, est.created_at DESC, est.id
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { filas, total };
  }

  // ───────────── experiencias ─────────────

  /** Experiencias de un establecimiento: solo activas (público) o todas (gestión). */
  experienciasDe(
    establecimientoId: string,
    soloActivas: boolean,
    ejecutor: Consulta = this.db,
  ): Promise<FilaExperiencia[]> {
    return ejecutor.filas<FilaExperiencia>(
      `SELECT ${COLUMNAS_EXPERIENCIA}
         FROM experiencias e
        WHERE e.establecimiento_id = $1::uuid ${soloActivas ? 'AND e.activa' : ''}
        ORDER BY ${soloActivas ? 'e.destacada DESC, ' : ''}e.orden, e.titulo, e.id`,
      [establecimientoId],
    );
  }

  experienciaPorId(id: string, ejecutor: Consulta = this.db): Promise<FilaExperiencia | undefined> {
    return ejecutor.fila<FilaExperiencia>(`SELECT ${COLUMNAS_EXPERIENCIA} FROM experiencias e WHERE e.id = $1::uuid`, [
      id,
    ]);
  }

  /** La experiencia bloqueada (`FOR UPDATE`) con su establecimiento: sirve para comprobar el alcance antes de escribir. */
  bloquearExperiencia(
    tx: Consulta,
    id: string,
  ): Promise<{ id: string; establecimientoId: string; activa: boolean } | undefined> {
    return tx.fila('SELECT id, establecimiento_id, activa FROM experiencias WHERE id = $1::uuid FOR UPDATE', [id]);
  }

  /** ¿La experiencia es de ese establecimiento y está activa? (para validar una solicitud). */
  async experienciaActivaDe(
    establecimientoId: string,
    experienciaId: string,
    ejecutor: Consulta = this.db,
  ): Promise<boolean> {
    return !!(await ejecutor.fila(
      'SELECT 1 FROM experiencias WHERE id = $1::uuid AND establecimiento_id = $2::uuid AND activa',
      [experienciaId, establecimientoId],
    ));
  }

  async insertarExperiencia(
    tx: Consulta,
    establecimientoId: string,
    e: ExperienciaEntrada,
    destacada = false,
  ): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO experiencias (establecimiento_id, titulo, categoria, resumen, descripcion, precio, unidad_precio,
                                 duracion_minutos, capacidad_maxima, edad_minima, dias, hora_inicio, hora_fin, incluye,
                                 no_incluye, recomendaciones, imagen, galeria, video_url, promocion, promocion_hasta,
                                 activa, destacada, orden)
       SELECT $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::numeric, $7::text, $8::integer, $9::integer,
              $10::smallint, $11::text[], $12::time, $13::time, $14::text[], $15::text[], $16::text, $17::text,
              $18::text[], $19::text, $20::text, $21::date, $22::boolean, $23::boolean,
              COALESCE((SELECT max(orden) + 1 FROM experiencias WHERE establecimiento_id = $1::uuid), 0)
       RETURNING id`,
      [
        establecimientoId,
        e.titulo,
        e.categoria,
        e.resumen,
        e.descripcion,
        e.precio,
        e.unidadPrecio,
        e.duracionMinutos,
        e.capacidadMaxima,
        e.edadMinima,
        e.dias,
        e.horaInicio,
        e.horaFin,
        e.incluye,
        e.noIncluye,
        e.recomendaciones,
        e.imagen,
        e.galeria,
        e.videoUrl,
        e.promocion,
        e.promocionHasta,
        e.activa,
        destacada,
      ],
    );
    if (!fila) throw new Error('El INSERT de experiencia no devolvió id.');
    return fila.id;
  }

  /** Reemplazo total de los campos editables; `destacada` solo cambia si llega (el admin). */
  async actualizarExperiencia(tx: Consulta, id: string, e: ExperienciaEntrada, destacada?: boolean): Promise<void> {
    await tx.ejecutar(
      `UPDATE experiencias
          SET titulo = $2::text, categoria = $3::text, resumen = $4::text, descripcion = $5::text, precio = $6::numeric,
              unidad_precio = $7::text, duracion_minutos = $8::integer, capacidad_maxima = $9::integer,
              edad_minima = $10::smallint, dias = $11::text[], hora_inicio = $12::time, hora_fin = $13::time,
              incluye = $14::text[], no_incluye = $15::text[], recomendaciones = $16::text, imagen = $17::text,
              galeria = $18::text[], video_url = $19::text, promocion = $20::text, promocion_hasta = $21::date,
              activa = $22::boolean, destacada = COALESCE($23::boolean, destacada)
        WHERE id = $1::uuid`,
      [
        id,
        e.titulo,
        e.categoria,
        e.resumen,
        e.descripcion,
        e.precio,
        e.unidadPrecio,
        e.duracionMinutos,
        e.capacidadMaxima,
        e.edadMinima,
        e.dias,
        e.horaInicio,
        e.horaFin,
        e.incluye,
        e.noIncluye,
        e.recomendaciones,
        e.imagen,
        e.galeria,
        e.videoUrl,
        e.promocion,
        e.promocionHasta,
        e.activa,
        destacada ?? null,
      ],
    );
  }

  async activarExperiencia(tx: Consulta, id: string, activa: boolean): Promise<void> {
    await tx.ejecutar('UPDATE experiencias SET activa = $2::boolean WHERE id = $1::uuid', [id, activa]);
  }

  async eliminarExperiencia(tx: Consulta, id: string): Promise<void> {
    await tx.ejecutar('DELETE FROM experiencias WHERE id = $1::uuid', [id]);
  }

  // ───────────── solicitudes ─────────────

  async insertarSolicitud(establecimientoId: string, s: SolicitudEntrada, ejecutor: Consulta = this.db): Promise<void> {
    await ejecutor.ejecutar(
      `INSERT INTO experiencia_solicitudes (establecimiento_id, experiencia_id, nombre, telefono, email, fecha_tentativa,
                                            num_personas, mensaje, acepta_datos)
       VALUES ($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::date, $7::integer, $8::text, true)`,
      [establecimientoId, s.experienciaId, s.nombre, s.telefono, s.email, s.fechaTentativa, s.numPersonas, s.mensaje],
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
    if (filtro.establecimientoId) donde.push(`s.establecimiento_id = ${par(filtro.establecimientoId)}::uuid`);
    if (filtro.estado) donde.push(`s.estado = ${par(filtro.estado)}::text`);
    if (filtro.experienciaId) donde.push(`s.experiencia_id = ${par(filtro.experienciaId)}::uuid`);
    const condicion = donde.length ? donde.join(' AND ') : 'true';

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total FROM experiencia_solicitudes s WHERE ${condicion}`,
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

  solicitudPorId(id: string, ejecutor: Consulta = this.db): Promise<FilaSolicitud | undefined> {
    return ejecutor.fila<FilaSolicitud>(`SELECT ${COLUMNAS_SOLICITUD} ${DESDE_SOLICITUD} WHERE s.id = $1::uuid`, [id]);
  }

  bloquearSolicitud(tx: Consulta, id: string): Promise<{ id: string; establecimientoId: string } | undefined> {
    return tx.fila('SELECT id, establecimiento_id FROM experiencia_solicitudes WHERE id = $1::uuid FOR UPDATE', [id]);
  }

  /** Aplica `estado` y/o `notaInterna`. `atendida_en` se fija al pasar a atendida o descartada (sin pisarlo) y se limpia al volver a nueva. */
  async actualizarSolicitud(
    tx: Consulta,
    id: string,
    cambio: { estado?: EstadoSolicitud; notaInterna?: string },
  ): Promise<void> {
    await tx.ejecutar(
      `UPDATE experiencia_solicitudes
          SET estado = COALESCE($2::text, estado),
              nota_interna = COALESCE($3::text, nota_interna),
              atendida_en = CASE WHEN $2::text IS NULL THEN atendida_en
                                 WHEN $2::text = 'nueva' THEN NULL
                                 ELSE COALESCE(atendida_en, now()) END
        WHERE id = $1::uuid`,
      [id, cambio.estado ?? null, cambio.notaInterna ?? null],
    );
  }

  // ───────────── eventos y resumen ─────────────

  async insertarEvento(establecimientoId: string, tipo: EventoEstablecimiento): Promise<void> {
    await this.db.ejecutar(
      'INSERT INTO establecimiento_eventos (establecimiento_id, tipo) VALUES ($1::uuid, $2::text)',
      [establecimientoId, tipo],
    );
  }

  resumenAnfitrion(id: string, ejecutor: Consulta = this.db): Promise<FilaResumenAnfitrion | undefined> {
    return ejecutor.fila<FilaResumenAnfitrion>(
      `SELECT est.estado, est.motivo_suspension,
              ${sqlEventos30d('vista')} AS vistas30d,
              ${sqlEventos30d('whatsapp')} AS whatsapp30d,
              ${sqlEventos30d('telefono')} AS telefono30d,
              (SELECT count(*) FROM experiencia_solicitudes s
                WHERE s.establecimiento_id = est.id AND s.created_at >= now() - interval '30 days') AS solicitudes30d,
              (SELECT count(*) FROM experiencia_solicitudes s
                WHERE s.establecimiento_id = est.id AND s.estado = 'nueva') AS solicitudes_nuevas,
              (SELECT count(*) FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa) AS experiencias_activas
         FROM establecimientos est
        WHERE est.id = $1::uuid`,
      [id],
    );
  }
}
