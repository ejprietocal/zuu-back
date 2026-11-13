-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0003
-- Quita lo que creó 0003_profesionales_ficha.up.sql, en orden inverso de dependencias.
-- ¡Se pierden los datos de la Entrega 2A! Las fichas conservan solo lo de la 0001 (especialidad en texto libre,
-- descripción, municipio, verificado); se borran los municipios de atención y los eventos de contacto, y los servicios
-- pierden unidad, orden y la baja lógica deja de tener efecto (los servicios dados de baja siguen con activo = false).
--
-- Con la 0100 aplicada, `npm run migration:revert` revierte primero la 0101 y la 0100 (que vacía las tablas de negocio):
-- la 0003 queda para el tercer `revert`. Para quitar SOLO la 0003 conservando datos, aplica este archivo a mano (psql) y
-- borra sus filas de control: DELETE FROM schema_migrations WHERE version IN ('0003', '0101').
-- =============================================================================

DROP TRIGGER IF EXISTS profesionales_invariantes ON profesionales;
DROP FUNCTION IF EXISTS profesionales_invariantes();

DROP TABLE IF EXISTS profesional_contactos;
DROP TABLE IF EXISTS profesional_municipios;

DROP INDEX IF EXISTS servicios_profesional_activos_idx;
ALTER TABLE servicios
  DROP CONSTRAINT IF EXISTS servicios_precio_maximo,
  DROP CONSTRAINT IF EXISTS servicios_unidad_check,
  ALTER COLUMN precio DROP NOT NULL,
  ALTER COLUMN precio DROP DEFAULT,
  DROP COLUMN IF EXISTS orden,
  DROP COLUMN IF EXISTS unidad;

DROP INDEX IF EXISTS profesionales_publicados_idx;
DROP INDEX IF EXISTS profesionales_municipio_idx;
ALTER TABLE profesionales
  DROP CONSTRAINT IF EXISTS profesionales_verificado_en_coherente,
  DROP CONSTRAINT IF EXISTS profesionales_enfoques_maximo,
  DROP CONSTRAINT IF EXISTS profesionales_modalidades_validas,
  DROP CONSTRAINT IF EXISTS profesionales_dias_validos,
  DROP CONSTRAINT IF EXISTS profesionales_num_calificaciones_check,
  DROP CONSTRAINT IF EXISTS profesionales_calificacion_check,
  DROP CONSTRAINT IF EXISTS profesionales_tarifa_consulta_check,
  DROP CONSTRAINT IF EXISTS profesionales_experiencia_anios_check,
  DROP CONSTRAINT IF EXISTS profesionales_especialidad_codigo_check,
  DROP COLUMN IF EXISTS ficha_completa,
  DROP COLUMN IF EXISTS verificado_en,
  DROP COLUMN IF EXISTS activo,
  DROP COLUMN IF EXISTS num_calificaciones,
  DROP COLUMN IF EXISTS calificacion,
  DROP COLUMN IF EXISTS modalidades,
  DROP COLUMN IF EXISTS recibe_consultas,
  DROP COLUMN IF EXISTS hora_fin,
  DROP COLUMN IF EXISTS hora_inicio,
  DROP COLUMN IF EXISTS dias_atencion,
  DROP COLUMN IF EXISTS telefono,
  DROP COLUMN IF EXISTS tarifa_consulta,
  DROP COLUMN IF EXISTS experiencia_anios,
  DROP COLUMN IF EXISTS enfoques,
  DROP COLUMN IF EXISTS especialidad_codigo,
  DROP COLUMN IF EXISTS titulo,
  ALTER COLUMN especialidad DROP DEFAULT;
