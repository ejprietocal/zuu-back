import { Injectable } from '@nestjs/common';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { DIAS_POR_VENCER, ROLES_CON_MEMBRESIA, type EstadoMembresia } from './domain/vocabularios.js';
import type { FilaMembresia, FilaMembresiaAdmin, FilaPago, FilaPlan, FilaPlanAdmin } from './domain/mapeo.js';
import type { PagoReporte } from './domain/agregaciones.js';
import type { ConfigEntrada } from './domain/config.js';
import type { PlanEntrada } from './domain/planes.js';
import type { FiltroMembresiasAdminDto } from './dto/membresias.dto.js';

/** Roles con oferta como lista SQL (`'vendedor', 'anfitrion', …`): son constantes del código, nunca texto del usuario. */
const ROLES_SQL = ROLES_CON_MEMBRESIA.map((r) => `'${r}'`).join(', ');

const COLUMNAS_PLAN = `p.id, p.codigo, p.nombre, p.descripcion, p.precio_mensual, p.roles, p.prioridad, p.destacado,
  p.limite_publicaciones, p.limite_fotos, p.permite_video, p.orden`;

/** Membresía con su plan embebido. Las fechas de día salen como `AAAA-MM-DD` (nunca como `Date`). */
const COLUMNAS_MEMBRESIA = `m.id, m.usuario_id, m.plan_id, m.estado, m.mensaje_solicitud, m.precio_mensual, m.solicitada_en,
  to_char(m.inicio_en, 'YYYY-MM-DD') AS inicio_en, to_char(m.vence_en, 'YYYY-MM-DD') AS vence_en,
  m.aprobada_en, m.motivo, m.nota_admin,
  p.codigo AS plan_codigo, p.nombre AS plan_nombre, p.descripcion AS plan_descripcion,
  p.precio_mensual AS plan_precio_mensual, p.roles AS plan_roles, p.prioridad AS plan_prioridad,
  p.destacado AS plan_destacado, p.limite_publicaciones AS plan_limite_publicaciones,
  p.limite_fotos AS plan_limite_fotos, p.permite_video AS plan_permite_video, p.orden AS plan_orden`;

const DESDE_MEMBRESIA = `FROM membresias m JOIN membresia_planes p ON p.id = m.plan_id`;

/** Rol actual del usuario si es uno de los 4 con oferta. */
const ROL_DEL_USUARIO = (usuario: string): string =>
  `(SELECT r.codigo FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
     WHERE ur.usuario_id = ${usuario} AND r.codigo IN (${ROLES_SQL}) LIMIT 1)`;

/** Nombre del negocio del usuario: su tienda, establecimiento, empresa de transporte o (profesional) su propio nombre. */
const ENTIDAD_DEL_USUARIO = `COALESCE(
  (SELECT a.nombre FROM aliados a WHERE a.usuario_id = u.id),
  (SELECT e.nombre FROM establecimientos e WHERE e.usuario_id = u.id),
  (SELECT t.nombre_comercial FROM transportadores t WHERE t.usuario_id = u.id),
  (SELECT u.nombre FROM profesionales pr WHERE pr.usuario_id = u.id))`;

/** Vigente = `activa` cuyo último día vigente no ha pasado (`$n` es el día de hoy). */
const VIGENTE = (hoy: string): string => `(m.estado = 'activa' AND m.vence_en >= ${hoy}::date)`;

export interface CuentaMembresia {
  activo: boolean;
  /** Su rol si es uno de los 4 con oferta; `null` si no (comprador, administrador…). */
  rol: string | null;
}

export interface FilaConteos {
  activas: number;
  porVencer: number;
  vencidas: number;
  solicitudes: number;
  mrr: number;
}

export interface NuevoPagoFila {
  membresiaId: string;
  monto: number;
  meses: number;
  metodo: string;
  referencia: string;
  pagadoEn: string;
  periodoDesde: string;
  periodoHasta: string;
  registradoPor: string | null;
}

/** Acceso a datos de Membresías. Todo el SQL del módulo vive aquí; las reglas, en `domain/` y en los servicios. */
@Injectable()
export class MembresiasRepository {
  constructor(private readonly db: DatabaseService) {}

  // ───────────── configuración ─────────────

  async config(ejecutor: Consulta = this.db): Promise<ConfigEntrada> {
    const fila = await ejecutor.fila<ConfigEntrada>(
      `SELECT precio_minimo, precio_maximo, exigir_membresia FROM membresia_config WHERE id = 1`,
    );
    return fila ?? { precioMinimo: 19900, precioMaximo: 39900, exigirMembresia: true };
  }

  async guardarConfig(tx: Consulta, c: ConfigEntrada): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO membresia_config (id, precio_minimo, precio_maximo, exigir_membresia) VALUES (1, $1, $2, $3)
       ON CONFLICT (id) DO UPDATE
          SET precio_minimo = EXCLUDED.precio_minimo, precio_maximo = EXCLUDED.precio_maximo,
              exigir_membresia = EXCLUDED.exigir_membresia`,
      [c.precioMinimo, c.precioMaximo, c.exigirMembresia],
    );
  }

  // ───────────── planes ─────────────

  /** Planes activos para el público; con `rol`, solo los que lo incluyen. */
  planesPublicos(rol?: string): Promise<FilaPlan[]> {
    return this.db.filas<FilaPlan>(
      `SELECT ${COLUMNAS_PLAN}
         FROM membresia_planes p
        WHERE p.activo ${rol ? 'AND $1::text = ANY (p.roles)' : ''}
        ORDER BY p.orden, p.precio_mensual, p.nombre`,
      rol ? [rol] : [],
    );
  }

  planesAdmin(hoy: string): Promise<FilaPlanAdmin[]> {
    return this.db.filas<FilaPlanAdmin>(
      `SELECT ${COLUMNAS_PLAN}, p.activo, p.created_at AS creado_en,
              (SELECT count(*) FROM membresias m WHERE m.plan_id = p.id AND ${VIGENTE('$1')}) AS membresias_activas
         FROM membresia_planes p
        ORDER BY p.orden, p.precio_mensual, p.nombre`,
      [hoy],
    );
  }

  planAdmin(id: string, hoy: string, ejecutor: Consulta = this.db): Promise<FilaPlanAdmin | undefined> {
    return ejecutor.fila<FilaPlanAdmin>(
      `SELECT ${COLUMNAS_PLAN}, p.activo, p.created_at AS creado_en,
              (SELECT count(*) FROM membresias m WHERE m.plan_id = p.id AND ${VIGENTE('$2')}) AS membresias_activas
         FROM membresia_planes p
        WHERE p.id = $1::uuid`,
      [id, hoy],
    );
  }

  /** Plan con su estado (`activo`), para decidir si se puede solicitar. */
  plan(id: string, ejecutor: Consulta = this.db): Promise<(FilaPlan & { activo: boolean }) | undefined> {
    return ejecutor.fila<FilaPlan & { activo: boolean }>(
      `SELECT ${COLUMNAS_PLAN}, p.activo FROM membresia_planes p WHERE p.id = $1::uuid`,
      [id],
    );
  }

  async codigosDePlanes(ejecutor: Consulta): Promise<Set<string>> {
    const filas = await ejecutor.filas<{ codigo: string }>(`SELECT codigo FROM membresia_planes`);
    return new Set(filas.map((f) => f.codigo));
  }

  async insertarPlan(tx: Consulta, p: PlanEntrada, codigo: string): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO membresia_planes
         (codigo, nombre, descripcion, precio_mensual, roles, prioridad, destacado, limite_publicaciones, limite_fotos,
          permite_video, orden)
       VALUES ($1, $2, $3, $4, $5::text[], $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        codigo,
        p.nombre,
        p.descripcion,
        p.precioMensual,
        p.roles,
        p.prioridad,
        p.destacado,
        p.limitePublicaciones,
        p.limiteFotos,
        p.permiteVideo,
        p.orden,
      ],
    );
    return (fila as { id: string }).id;
  }

  async actualizarPlan(tx: Consulta, id: string, p: PlanEntrada): Promise<void> {
    await tx.ejecutar(
      `UPDATE membresia_planes
          SET nombre = $2, descripcion = $3, precio_mensual = $4, roles = $5::text[], prioridad = $6, destacado = $7,
              limite_publicaciones = $8, limite_fotos = $9, permite_video = $10, orden = $11
        WHERE id = $1::uuid`,
      [
        id,
        p.nombre,
        p.descripcion,
        p.precioMensual,
        p.roles,
        p.prioridad,
        p.destacado,
        p.limitePublicaciones,
        p.limiteFotos,
        p.permiteVideo,
        p.orden,
      ],
    );
  }

  async activarPlan(tx: Consulta, id: string, activo: boolean): Promise<void> {
    await tx.ejecutar(`UPDATE membresia_planes SET activo = $2 WHERE id = $1::uuid`, [id, activo]);
  }

  // ───────────── cuentas ─────────────

  /** Cuenta del usuario y su rol con oferta, leídos de la base (no del token). */
  cuenta(usuarioId: string, ejecutor: Consulta = this.db): Promise<CuentaMembresia | undefined> {
    return ejecutor.fila<CuentaMembresia>(
      `SELECT u.activo, ${ROL_DEL_USUARIO('u.id')} AS rol FROM usuarios u WHERE u.id = $1::uuid`,
      [usuarioId],
    );
  }

  /** Serializa las operaciones de membresía de un mismo usuario (aprobar, solicitar, asignar…). */
  async bloquearUsuario(tx: Consulta, usuarioId: string): Promise<boolean> {
    const fila = await tx.fila(`SELECT id FROM usuarios WHERE id = $1::uuid FOR UPDATE`, [usuarioId]);
    return fila !== undefined;
  }

  /** ¿Su tienda, establecimiento o ficha puede salir hoy en los listados públicos? (función SQL de la migración 0005) */
  async expone(usuarioId: string): Promise<boolean> {
    const fila = await this.db.fila<{ expone: boolean }>(`SELECT membresia_expone($1::uuid) AS expone`, [usuarioId]);
    return fila?.expone ?? true;
  }

  // ───────────── membresías ─────────────

  /** La `activa` (vigente o vencida) y la `solicitada` del usuario, con su plan. Como mucho una de cada una. */
  membresiasAbiertasDe(usuarioId: string, ejecutor: Consulta = this.db): Promise<FilaMembresia[]> {
    return ejecutor.filas<FilaMembresia>(
      `SELECT ${COLUMNAS_MEMBRESIA} ${DESDE_MEMBRESIA}
        WHERE m.usuario_id = $1::uuid AND m.estado IN ('activa', 'solicitada')`,
      [usuarioId],
    );
  }

  /** Membresía con su plan (sin datos del usuario). */
  membresia(id: string, ejecutor: Consulta = this.db): Promise<FilaMembresia | undefined> {
    return ejecutor.fila<FilaMembresia>(
      `SELECT ${COLUMNAS_MEMBRESIA} ${DESDE_MEMBRESIA} WHERE m.id = $1::uuid`,
      [id],
    );
  }

  /** Membresía con plan y datos del usuario; con `bloquear`, bloquea la fila dentro de la transacción. */
  membresiaAdmin(id: string, ejecutor: Consulta = this.db, bloquear = false): Promise<FilaMembresiaAdmin | undefined> {
    return ejecutor.fila<FilaMembresiaAdmin>(
      `SELECT ${COLUMNAS_MEMBRESIA}, u.nombre AS usuario_nombre, u.email AS usuario_email,
              ${ROL_DEL_USUARIO('u.id')} AS usuario_rol, ${ENTIDAD_DEL_USUARIO} AS entidad
         ${DESDE_MEMBRESIA} JOIN usuarios u ON u.id = m.usuario_id
        WHERE m.id = $1::uuid
        ${bloquear ? 'FOR UPDATE OF m' : ''}`,
      [id],
    );
  }

  async listarAdmin(
    f: FiltroMembresiasAdminDto,
    ventana: VentanaPagina,
    hoy: string,
  ): Promise<{ filas: FilaMembresiaAdmin[]; total: number }> {
    const parametros: unknown[] = [hoy];
    // `$1` (hoy) se referencia siempre, así PostgreSQL puede tipar todos los parámetros aunque ningún filtro lo use.
    const donde: string[] = ['$1::date IS NOT NULL'];
    const agregar = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };

    const estado = f.estado as EstadoMembresia | undefined;
    if (estado === 'activa') donde.push(`m.estado = 'activa' AND m.vence_en >= $1::date`);
    else if (estado === 'vencida') donde.push(`m.estado = 'activa' AND m.vence_en < $1::date`);
    else if (estado) donde.push(`m.estado = ${agregar(estado)}`);
    if (f.rol)
      donde.push(
        `EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                  WHERE ur.usuario_id = m.usuario_id AND r.codigo = ${agregar(f.rol)})`,
      );
    if (f.planId) donde.push(`m.plan_id = ${agregar(f.planId)}::uuid`);
    if (f.q) {
      const patron = agregar(`%${escaparLike(f.q)}%`);
      donde.push(`(u.nombre ILIKE ${patron} OR u.email ILIKE ${patron} OR ent.nombre ILIKE ${patron})`);
    }
    if (f.porVencer)
      donde.push(`m.estado = 'activa' AND m.vence_en >= $1::date AND m.vence_en <= $1::date + ${DIAS_POR_VENCER}`);

    const desde = `${DESDE_MEMBRESIA}
       JOIN usuarios u ON u.id = m.usuario_id
       LEFT JOIN LATERAL (SELECT ${ENTIDAD_DEL_USUARIO} AS nombre) ent ON true`;
    const filtro = `WHERE ${donde.join(' AND ')}`;

    const total = await this.db.fila<{ n: number }>(
      `SELECT count(*) AS n ${desde} ${filtro}`,
      parametros,
    );
    const pagina = [...parametros, ventana.limite, ventana.desplazamiento];
    const filas = await this.db.filas<FilaMembresiaAdmin>(
      `SELECT ${COLUMNAS_MEMBRESIA}, u.nombre AS usuario_nombre, u.email AS usuario_email,
              ${ROL_DEL_USUARIO('u.id')} AS usuario_rol, ent.nombre AS entidad
         ${desde} ${filtro}
        ORDER BY (m.estado = 'solicitada') DESC, m.vence_en ASC NULLS LAST, m.solicitada_en DESC, m.id
        LIMIT $${pagina.length - 1} OFFSET $${pagina.length}`,
      pagina,
    );
    return { filas, total: total?.n ?? 0 };
  }

  async insertarSolicitud(tx: Consulta, usuarioId: string, planId: string, mensaje: string): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO membresias (usuario_id, plan_id, estado, mensaje_solicitud)
       VALUES ($1::uuid, $2::uuid, 'solicitada', $3) RETURNING id`,
      [usuarioId, planId, mensaje],
    );
    return (fila as { id: string }).id;
  }

  /** Cierra la solicitud abierta del usuario con un motivo; devuelve su id (o `undefined` si no había). */
  async cerrarSolicitudAbierta(tx: Consulta, usuarioId: string, motivo: string): Promise<string | undefined> {
    const fila = await tx.fila<{ id: string }>(
      `UPDATE membresias SET estado = 'cancelada', motivo = $2
        WHERE usuario_id = $1::uuid AND estado = 'solicitada' RETURNING id`,
      [usuarioId, motivo],
    );
    return fila?.id;
  }

  /** Cancela la membresía `activa` (vigente o vencida) del usuario, si tiene, con un motivo. */
  async cancelarActivaDe(tx: Consulta, usuarioId: string, motivo: string): Promise<void> {
    await tx.ejecutar(`UPDATE membresias SET estado = 'cancelada', motivo = $2 WHERE usuario_id = $1::uuid AND estado = 'activa'`, [
      usuarioId,
      motivo,
    ]);
  }

  /** Pasa una solicitud a `activa`: copia el precio del plan y fija la vigencia. */
  async activar(
    tx: Consulta,
    id: string,
    vigencia: { precio: number; inicio: string; vence: string; nota: string | null },
  ): Promise<void> {
    await tx.ejecutar(
      `UPDATE membresias
          SET estado = 'activa', precio_mensual = $2, inicio_en = $3::date, vence_en = $4::date, aprobada_en = now(),
              motivo = NULL, nota_admin = COALESCE($5, nota_admin)
        WHERE id = $1::uuid`,
      [id, vigencia.precio, vigencia.inicio, vigencia.vence, vigencia.nota],
    );
  }

  /** Crea directamente una membresía `activa` (asignación del admin). */
  async insertarActiva(
    tx: Consulta,
    datos: { usuarioId: string; planId: string; precio: number; inicio: string; vence: string; nota: string },
  ): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO membresias
         (usuario_id, plan_id, estado, precio_mensual, inicio_en, vence_en, aprobada_en, nota_admin)
       VALUES ($1::uuid, $2::uuid, 'activa', $3, $4::date, $5::date, now(), $6)
       RETURNING id`,
      [datos.usuarioId, datos.planId, datos.precio, datos.inicio, datos.vence, datos.nota],
    );
    return (fila as { id: string }).id;
  }

  async cerrar(tx: Consulta, id: string, estado: 'rechazada' | 'cancelada', motivo: string): Promise<void> {
    await tx.ejecutar(`UPDATE membresias SET estado = $2, motivo = $3 WHERE id = $1::uuid`, [id, estado, motivo]);
  }

  async extenderVigencia(tx: Consulta, id: string, vence: string): Promise<void> {
    await tx.ejecutar(`UPDATE membresias SET vence_en = $2::date WHERE id = $1::uuid`, [id, vence]);
  }

  // ───────────── pagos ─────────────

  async insertarPago(tx: Consulta, p: NuevoPagoFila): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO membresia_pagos
         (membresia_id, monto, meses, metodo, referencia, pagado_en, periodo_desde, periodo_hasta, registrado_por)
       VALUES ($1::uuid, $2, $3, $4, $5, $6::date, $7::date, $8::date, $9::uuid)
       RETURNING id`,
      [
        p.membresiaId,
        p.monto,
        p.meses,
        p.metodo,
        p.referencia,
        p.pagadoEn,
        p.periodoDesde,
        p.periodoHasta,
        p.registradoPor,
      ],
    );
    return (fila as { id: string }).id;
  }

  private static readonly COLUMNAS_PAGO = `pg.id, pg.membresia_id, pg.monto, pg.meses, pg.metodo, pg.referencia,
    to_char(pg.pagado_en, 'YYYY-MM-DD') AS pagado_en, to_char(pg.periodo_desde, 'YYYY-MM-DD') AS periodo_desde,
    to_char(pg.periodo_hasta, 'YYYY-MM-DD') AS periodo_hasta, pg.created_at AS creado_en,
    ar.nombre AS registrado_por_nombre`;

  pago(id: string, ejecutor: Consulta = this.db): Promise<(FilaPago & { registradoPorNombre: string | null }) | undefined> {
    return ejecutor.fila(
      `SELECT ${MembresiasRepository.COLUMNAS_PAGO}
         FROM membresia_pagos pg LEFT JOIN usuarios ar ON ar.id = pg.registrado_por
        WHERE pg.id = $1::uuid`,
      [id],
    );
  }

  pagosDeMembresia(membresiaId: string): Promise<(FilaPago & { registradoPorNombre: string | null })[]> {
    return this.db.filas(
      `SELECT ${MembresiasRepository.COLUMNAS_PAGO}
         FROM membresia_pagos pg LEFT JOIN usuarios ar ON ar.id = pg.registrado_por
        WHERE pg.membresia_id = $1::uuid
        ORDER BY pg.pagado_en DESC, pg.created_at DESC`,
      [membresiaId],
    );
  }

  /** Historial de pagos de todas las membresías del usuario, el más reciente primero (hasta 100). */
  pagosDeUsuario(usuarioId: string): Promise<(FilaPago & { registradoPorNombre: string | null })[]> {
    return this.db.filas(
      `SELECT ${MembresiasRepository.COLUMNAS_PAGO}
         FROM membresia_pagos pg
         JOIN membresias m ON m.id = pg.membresia_id
         LEFT JOIN usuarios ar ON ar.id = pg.registrado_por
        WHERE m.usuario_id = $1::uuid
        ORDER BY pg.pagado_en DESC, pg.created_at DESC
        LIMIT 100`,
      [usuarioId],
    );
  }

  // ───────────── resumen y reporte (admin) ─────────────

  async conteos(hoy: string): Promise<FilaConteos> {
    const fila = await this.db.fila<FilaConteos>(
      `SELECT count(*) FILTER (WHERE ${VIGENTE('$1')}) AS activas,
              count(*) FILTER (WHERE ${VIGENTE('$1')} AND m.vence_en <= $1::date + ${DIAS_POR_VENCER}) AS por_vencer,
              count(*) FILTER (WHERE m.estado = 'activa' AND m.vence_en < $1::date) AS vencidas,
              count(*) FILTER (WHERE m.estado = 'solicitada') AS solicitudes,
              COALESCE(sum(m.precio_mensual) FILTER (WHERE ${VIGENTE('$1')}), 0) AS mrr
         FROM membresias m`,
      [hoy],
    );
    return fila ?? { activas: 0, porVencer: 0, vencidas: 0, solicitudes: 0, mrr: 0 };
  }

  /** Solicitudes abiertas de usuarios activos (las que el admin puede resolver). */
  async solicitudesPorAprobar(): Promise<number> {
    const fila = await this.db.fila<{ n: number }>(
      `SELECT count(*) AS n FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
        WHERE m.estado = 'solicitada' AND u.activo`,
    );
    return fila?.n ?? 0;
  }

  async mrrPorPlan(hoy: string): Promise<{ planId: string; nombre: string; activas: number; mrr: number }[]> {
    return this.db.filas(
      `SELECT p.id AS plan_id, p.nombre,
              count(m.id) FILTER (WHERE ${VIGENTE('$1')}) AS activas,
              COALESCE(sum(m.precio_mensual) FILTER (WHERE ${VIGENTE('$1')}), 0) AS mrr
         FROM membresia_planes p LEFT JOIN membresias m ON m.plan_id = p.id
        GROUP BY p.id, p.orden, p.nombre
        ORDER BY p.orden, p.nombre`,
      [hoy],
    );
  }

  async mrrPorRol(hoy: string): Promise<{ rol: string; activas: number; mrr: number }[]> {
    return this.db.filas(
      `SELECT r.codigo AS rol,
              count(m.id) FILTER (WHERE ${VIGENTE('$1')}) AS activas,
              COALESCE(sum(m.precio_mensual) FILTER (WHERE ${VIGENTE('$1')}), 0) AS mrr
         FROM membresias m
         JOIN usuarios_roles ur ON ur.usuario_id = m.usuario_id
         JOIN roles r ON r.id = ur.rol_id
        WHERE r.codigo IN (${ROLES_SQL})
        GROUP BY r.codigo`,
      [hoy],
    );
  }

  /** Suma de pagos por mes (`AAAA-MM`) entre dos días (`hasta` exclusivo). */
  ingresosPorMes(desde: string, hastaExclusivo: string): Promise<{ periodo: string; ingresos: number }[]> {
    return this.db.filas(
      `SELECT to_char(pagado_en, 'YYYY-MM') AS periodo, COALESCE(sum(monto), 0) AS ingresos
         FROM membresia_pagos
        WHERE pagado_en >= $1::date AND pagado_en < $2::date
        GROUP BY 1`,
      [desde, hastaExclusivo],
    );
  }

  /** Pagos del rango con su plan y el rol del usuario, para el reporte. */
  pagosParaReporte(desde: string, hastaExclusivo: string): Promise<PagoReporte[]> {
    return this.db.filas<PagoReporte>(
      `SELECT to_char(pg.pagado_en, 'YYYY-MM') AS periodo, pg.monto, m.plan_id, p.nombre AS plan_nombre,
              COALESCE(${ROL_DEL_USUARIO('m.usuario_id')}, p.roles[1]) AS rol
         FROM membresia_pagos pg
         JOIN membresias m ON m.id = pg.membresia_id
         JOIN membresia_planes p ON p.id = m.plan_id
        WHERE pg.pagado_en >= $1::date AND pg.pagado_en < $2::date`,
      [desde, hastaExclusivo],
    );
  }
}
