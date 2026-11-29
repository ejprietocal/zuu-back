-- =============================================================================
-- Zu Agro · Reversión de la migración 0008 · Transporte y logística
-- =============================================================================
-- Quita lo que creó 0008_transporte_publico.up.sql, en orden inverso de dependencias.
-- ¡Se pierden las zonas, las solicitudes de flete y los datos del perfil público (descripción, contacto, foto,
-- verificación)! Las filas de `transportadores` y sus columnas de la 0001 se conservan.
--
-- Con la 0100 aplicada, `npm run migration:revert` revierte primero la 0109 y las demás migraciones posteriores (la 0100
-- vacía las tablas de negocio): la 0008 queda para un revert posterior.
-- =============================================================================

DROP TABLE IF EXISTS flete_solicitudes;
DROP TABLE IF EXISTS transportador_zonas;

DROP TRIGGER IF EXISTS transportadores_slug ON transportadores;
DROP FUNCTION IF EXISTS transportadores_asignar_slug();
DROP INDEX IF EXISTS transportadores_slug_uk;

ALTER TABLE transportadores
  DROP CONSTRAINT IF EXISTS transportadores_vehiculo_check,
  DROP CONSTRAINT IF EXISTS transportadores_tipo_vehiculo_largo_check,
  DROP CONSTRAINT IF EXISTS transportadores_descripcion_check,
  DROP CONSTRAINT IF EXISTS transportadores_telefono_check,
  DROP CONSTRAINT IF EXISTS transportadores_whatsapp_check,
  DROP CONSTRAINT IF EXISTS transportadores_foto_check,
  DROP CONSTRAINT IF EXISTS transportadores_verificado_coherente;

ALTER TABLE transportadores
  DROP COLUMN IF EXISTS slug,
  DROP COLUMN IF EXISTS vehiculo,
  DROP COLUMN IF EXISTS descripcion,
  DROP COLUMN IF EXISTS telefono,
  DROP COLUMN IF EXISTS whatsapp,
  DROP COLUMN IF EXISTS foto,
  DROP COLUMN IF EXISTS verificado,
  DROP COLUMN IF EXISTS verificado_en;

ALTER TABLE transportadores ALTER COLUMN tipo_vehiculo DROP DEFAULT;

DROP FUNCTION IF EXISTS transportador_slug_libre(text, uuid);
DROP FUNCTION IF EXISTS transportador_slug_base(text);

COMMENT ON COLUMN transportadores.tipo_vehiculo IS NULL;
COMMENT ON COLUMN transportadores.activo IS NULL;
