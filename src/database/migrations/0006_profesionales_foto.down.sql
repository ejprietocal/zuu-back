-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0006 · Foto de perfil de los profesionales
-- =============================================================================
-- Quita la columna `profesionales.foto` (se pierden los enlaces de foto).
-- =============================================================================

ALTER TABLE profesionales DROP CONSTRAINT IF EXISTS profesionales_foto_check;
ALTER TABLE profesionales DROP COLUMN IF EXISTS foto;
