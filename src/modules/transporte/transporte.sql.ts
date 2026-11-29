import { DESCRIPCION_MIN, NOMBRE_MIN } from './domain/perfil.js';

/*
 * Fragmentos SQL de Transporte. Alias: `t` transportador, `u` su dueño, `mb`/`db` municipio y departamento base.
 * La completitud aquí y en `domain/perfil.ts` (faltantesDePerfil) es el MISMO criterio: si cambias uno, cambia el otro.
 */

/** Cuenta del dueño activa y con el rol `transportador` vigente (leído de la base, no del token). */
export const SQL_CUENTA_VIGENTE = `(u.activo AND EXISTS (
  SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
   WHERE ur.usuario_id = u.id AND r.codigo = 'transportador'))`;

/** Perfil completo: lo mínimo para mostrarse en el directorio. */
export const SQL_COMPLETO = `(char_length(t.nombre_comercial) >= ${NOMBRE_MIN}
  AND t.vehiculo IS NOT NULL
  AND t.capacidad_kg IS NOT NULL
  AND (t.telefono IS NOT NULL OR t.whatsapp IS NOT NULL)
  AND char_length(t.descripcion) >= ${DESCRIPCION_MIN}
  AND EXISTS (SELECT 1 FROM transportador_zonas zc WHERE zc.transportador_id = t.id))`;

/** Sale en el directorio: interruptor del admin, cuenta vigente, perfil completo y membresía que lo expone (0005). */
export const SQL_VISIBLE = `(t.activo AND ${SQL_CUENTA_VIGENTE} AND ${SQL_COMPLETO} AND membresia_expone(t.usuario_id))`;

/** Zonas como JSON, ordenadas por departamento y, dentro, el departamento completo primero. */
const SQL_ZONAS = `COALESCE((
  SELECT json_agg(json_build_object('departamentoId', z.departamento_id, 'departamento', dz.nombre,
                                    'municipioId', z.municipio_id, 'municipio', mz.nombre)
                  ORDER BY unaccent(lower(dz.nombre)), z.municipio_id IS NOT NULL, unaccent(lower(mz.nombre)))
    FROM transportador_zonas z
    JOIN departamentos dz ON dz.id = z.departamento_id
    LEFT JOIN municipios mz ON mz.id = z.municipio_id
   WHERE z.transportador_id = t.id), '[]'::json) AS zonas`;

export const DESDE_TRANSPORTADOR = `
  FROM transportadores t
  JOIN usuarios u ON u.id = t.usuario_id
  JOIN municipios mb ON mb.id = t.municipio_base_id
  JOIN departamentos db ON db.id = mb.departamento_id`;

/** Tarjeta del directorio (`TransportadorResumen`). */
export const COLUMNAS_RESUMEN = `
  t.id, t.slug, t.nombre_comercial AS nombre, t.foto, t.vehiculo, t.capacidad_kg,
  t.municipio_base_id, mb.nombre AS municipio_base, db.nombre AS departamento_base,
  t.telefono, t.whatsapp, t.verificado, membresia_destacada(t.usuario_id) AS destacado,
  ${SQL_ZONAS}`;

/** Perfil público (`Transportador`). */
export const COLUMNAS_DETALLE = `${COLUMNAS_RESUMEN},
  t.descripcion, t.tipo_vehiculo AS vehiculo_detalle, t.verificado_en, t.created_at AS miembro_desde`;

/** Vista de gestión (`TransportadorGestion`, sin lo derivado que arma `domain/mapeo.ts`). */
export const COLUMNAS_GESTION = `${COLUMNAS_DETALLE},
  t.placa, t.activo, t.usuario_id,
  u.nombre AS propietario_nombre, u.email AS propietario_email, u.telefono AS propietario_telefono, u.activo AS propietario_activo,
  ${SQL_CUENTA_VIGENTE} AS cuenta_vigente,
  membresia_expone(t.usuario_id) AS expuesto,
  (SELECT v.plan_nombre FROM v_membresia_vigente v WHERE v.usuario_id = t.usuario_id) AS plan_vigente,
  (SELECT count(*) FROM flete_solicitudes s WHERE s.transportador_id = t.id AND s.estado = 'nueva') AS solicitudes_nuevas,
  (SELECT count(*) FROM flete_solicitudes s WHERE s.transportador_id = t.id) AS solicitudes_total`;

/** Orden del directorio: prioridad del plan del dueño, verificados, luego por nombre. */
export const ORDEN_DIRECTORIO = `membresia_prioridad(t.usuario_id) DESC, t.verificado DESC, unaccent(lower(t.nombre_comercial)), t.id`;

/** Columnas de una solicitud de flete (`SolicitudFlete`). Alias `s`. */
export const COLUMNAS_SOLICITUD = `
  s.id, s.transportador_id, t.nombre_comercial AS transportador, t.slug AS transportador_slug,
  s.nombre, s.telefono,
  s.origen_municipio_id, mo.nombre AS origen, dpo.nombre AS origen_departamento,
  s.destino_municipio_id, md.nombre AS destino, dpd.nombre AS destino_departamento,
  to_char(s.fecha, 'YYYY-MM-DD') AS fecha, s.tipo_carga, s.peso_kg, s.notas, s.estado, s.nota_interna,
  s.created_at AS creada_en, s.atendida_en`;

export const DESDE_SOLICITUD = `
  FROM flete_solicitudes s
  JOIN transportadores t ON t.id = s.transportador_id
  JOIN municipios mo ON mo.id = s.origen_municipio_id
  JOIN departamentos dpo ON dpo.id = mo.departamento_id
  JOIN municipios md ON md.id = s.destino_municipio_id
  JOIN departamentos dpd ON dpd.id = md.departamento_id`;
