import { ESPECIALIDADES } from '../../common/types/dominio.js';
import { NOMBRE_ESPECIALIDAD } from './domain/vocabularios.js';

/*
 * Fragmentos de SQL compartidos por el directorio, la ficha propia y la administración. Son constantes (nunca llevan
 * valores del usuario). Alias fijos: p = profesionales, u = usuarios, m = municipios, d = departamentos.
 */

/** Estado derivado de la ficha (§7 del contrato, docs/contrato-profesionales.md). El mismo árbol está en `estadoDeFicha` (domain/ficha.ts). */
export const SQL_ESTADO_FICHA = `(CASE WHEN NOT p.activo THEN 'desactivada'
                                       WHEN p.verificado THEN 'publicada'
                                       WHEN p.ficha_completa THEN 'en_revision'
                                       ELSE 'incompleta' END)`;

/** El usuario dueño de la ficha tiene HOY el rol `profesional` (un solo rol por usuario, pero se mira la tabla). */
export const SQL_ROL_PROFESIONAL = `EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                                              WHERE ur.usuario_id = u.id AND r.codigo = 'profesional')`;

/**
 * Las cinco condiciones para salir en el directorio (E1 del contrato, docs/contrato-profesionales.md) más la membresía:
 * el dueño debe tener una vigente (`membresia_expone`; con el interruptor apagado siempre pasa; contrato de membresías, R7).
 */
export const SQL_PUBLICADA = `p.activo AND p.verificado AND p.ficha_completa AND p.especialidad_codigo IS NOT NULL
   AND u.activo AND ${SQL_ROL_PROFESIONAL} AND membresia_expone(p.usuario_id)`;

/** Nombre de la especialidad en español, generado desde `NOMBRE_ESPECIALIDAD` para que SQL y front no se desalineen. */
export const SQL_NOMBRE_ESPECIALIDAD = `(CASE p.especialidad_codigo ${ESPECIALIDADES.map(
  (c) => `WHEN '${c}' THEN '${NOMBRE_ESPECIALIDAD[c].replace(/'/g, "''")}'`,
).join(' ')} END)`;

/** Columnas comunes a todas las lecturas de ficha (sin teléfono ni correo: cada consulta decide si los incluye). */
export const COLUMNAS_FICHA = `
  p.id, p.usuario_id, u.nombre, p.foto, p.titulo, p.especialidad_codigo AS especialidad, p.enfoques, p.descripcion,
  p.experiencia_anios, p.municipio_id, m.nombre AS municipio_nombre, d.nombre AS departamento_nombre,
  p.calificacion, p.num_calificaciones, p.tarifa_consulta, p.verificado, p.activo, p.ficha_completa, p.verificado_en,
  u.activo AS usuario_activo, p.dias_atencion, to_char(p.hora_inicio, 'HH24:MI') AS hora_inicio,
  to_char(p.hora_fin, 'HH24:MI') AS hora_fin, p.recibe_consultas, p.modalidades,
  p.created_at AS creado_en, p.updated_at AS actualizado_en, ${SQL_ESTADO_FICHA} AS estado_ficha,
  (p.activo AND p.verificado AND p.ficha_completa AND p.especialidad_codigo IS NOT NULL AND u.activo
   AND membresia_expone(p.usuario_id)) AS visible_en_directorio`;

export const DESDE_FICHA = `
  FROM profesionales p
  JOIN usuarios u ON u.id = p.usuario_id
  JOIN municipios m ON m.id = p.municipio_id
  JOIN departamentos d ON d.id = m.departamento_id`;

/** Contactos de los últimos 30 días corridos de la ficha `p`. */
export const SQL_CONTACTOS_MES = `(SELECT count(*) FROM profesional_contactos c
                                     WHERE c.profesional_id = p.id AND c.created_at >= now() - interval '30 days')`;
