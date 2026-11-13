/*
 * Fragmentos de SQL compartidos por el catálogo, el panel del anfitrión y la administración de Experiencias. Son
 * constantes (nunca llevan valores del usuario). Alias fijos: est = establecimientos, m = municipios, d = departamentos,
 * pr = precio de referencia (LATERAL), a = aliados, u = usuarios (dueño), e = experiencias, s = solicitudes, ex = experiencia
 * de una solicitud.
 */

/** Joins comunes de toda lectura de establecimiento. */
export const DESDE_ESTABLECIMIENTO = `
  FROM establecimientos est
  JOIN municipios m ON m.id = est.municipio_id
  JOIN departamentos d ON d.id = m.departamento_id`;

/** El precio de referencia más bajo entre las experiencias activas con precio (y su unidad). */
export const JOIN_PRECIO_DESDE = `
  LEFT JOIN LATERAL (SELECT e.precio, e.unidad_precio
                       FROM experiencias e
                      WHERE e.establecimiento_id = est.id AND e.activa AND e.precio IS NOT NULL
                      ORDER BY e.precio ASC, e.orden, e.id
                      LIMIT 1) pr ON true`;

/** Una promoción está vigente si no tiene fecha de fin o esa fecha es hoy o posterior (el pool trabaja en hora de Bogotá). */
export const SQL_PROMOCION_VIGENTE = `(e.promocion IS NOT NULL AND (e.promocion_hasta IS NULL OR e.promocion_hasta >= current_date))`;

/** Columnas de la tarjeta del catálogo (`EstablecimientoResumen`). Requiere `JOIN_PRECIO_DESDE`. */
export const COLUMNAS_RESUMEN = `
  est.id, est.slug, est.nombre, est.tipo, est.resumen, est.imagen, est.municipio_id, m.nombre AS municipio,
  m.departamento_id, d.nombre AS departamento,
  ARRAY(SELECT DISTINCT e.categoria FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa) AS categorias,
  pr.precio AS precio_desde, pr.unidad_precio AS unidad_precio_desde,
  (SELECT count(*) FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa) AS num_experiencias,
  EXISTS (SELECT 1 FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa AND ${SQL_PROMOCION_VIGENTE}) AS con_promocion,
  membresia_destacada(est.usuario_id) AS destacado, est.verificado`;

/** Columnas del perfil completo (resumen + detalle). */
export const COLUMNAS_DETALLE = `${COLUMNAS_RESUMEN},
  est.descripcion, est.direccion, est.lat, est.lng, est.telefono, est.whatsapp, est.sitio_web, est.instagram,
  est.horario_atencion, est.servicios, est.galeria, est.condiciones, est.bioseguridad, est.verificado_en,
  est.created_at AS creado_en,
  a.id AS aliado_id, a.slug AS aliado_slug, a.nombre AS aliado_nombre, a.logo AS aliado_logo`;

/** Columnas extra de la vista de gestión (lo no público). */
export const COLUMNAS_GESTION = `${COLUMNAS_DETALLE},
  est.estado, est.motivo_suspension, est.email_contacto, est.usuario_id,
  u.id AS propietario_id, u.nombre AS propietario_nombre, u.email AS propietario_email`;

/** El perfil público solo muestra la tienda vinculada si está aprobada. */
export const JOIN_ALIADO_PUBLICO = `LEFT JOIN aliados a ON a.id = est.aliado_id AND a.estado = 'aprobado'`;
/** Quien administra ve la tienda vinculada aunque ya no esté aprobada. */
export const JOIN_ALIADO_GESTION = `LEFT JOIN aliados a ON a.id = est.aliado_id`;
export const JOIN_PROPIETARIO = `LEFT JOIN usuarios u ON u.id = est.usuario_id`;

/** Columnas de una experiencia (`Experiencia`). Alias `e`. */
export const COLUMNAS_EXPERIENCIA = `
  e.id, e.establecimiento_id, e.titulo, e.categoria, e.resumen, e.descripcion, e.precio, e.unidad_precio,
  e.duracion_minutos, e.capacidad_maxima, e.edad_minima, e.dias,
  to_char(e.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(e.hora_fin, 'HH24:MI') AS hora_fin,
  e.incluye, e.no_incluye, e.recomendaciones, e.imagen, e.galeria, e.video_url, e.promocion,
  to_char(e.promocion_hasta, 'YYYY-MM-DD') AS promocion_hasta, e.activa, e.orden,
  e.created_at AS creada_en, e.updated_at AS actualizada_en`;

/** Columnas de una solicitud (`Solicitud`), con el nombre del establecimiento y el título de la experiencia. */
export const COLUMNAS_SOLICITUD = `
  s.id, s.establecimiento_id, est.nombre AS establecimiento, s.experiencia_id, ex.titulo AS experiencia,
  s.nombre, s.telefono, s.email, to_char(s.fecha_tentativa, 'YYYY-MM-DD') AS fecha_tentativa, s.num_personas,
  s.mensaje, s.estado, s.nota_interna, s.created_at AS creada_en, s.atendida_en`;

export const DESDE_SOLICITUD = `
  FROM experiencia_solicitudes s
  JOIN establecimientos est ON est.id = s.establecimiento_id
  LEFT JOIN experiencias ex ON ex.id = s.experiencia_id`;

/** Eventos de los últimos 30 días corridos de un tipo, para el establecimiento `est`. */
export const sqlEventos30d = (tipo: string): string =>
  `(SELECT count(*) FROM establecimiento_eventos ev
     WHERE ev.establecimiento_id = est.id AND ev.tipo = '${tipo}' AND ev.created_at >= now() - interval '30 days')`;

/**
 * Orden por relevancia del catálogo (§3.4 del contrato de Experiencias, con la prioridad de la membresía del contrato de
 * membresías, R7): primero la prioridad del plan del dueño (0 sin dueño o sin membresía), luego validados y recientes.
 */
export const ORDEN_RELEVANCIA = `membresia_prioridad(est.usuario_id) DESC, est.verificado DESC, est.created_at DESC, est.id`;

/** Nombre del plan de la membresía vigente del dueño del establecimiento `est` (`NULL` si no tiene o no hay dueño). */
export const SQL_PLAN_VIGENTE = `(SELECT v.plan_nombre FROM v_membresia_vigente v WHERE v.usuario_id = est.usuario_id)`;
