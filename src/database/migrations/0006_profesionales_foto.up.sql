-- =============================================================================
-- Zu-Agroo · Migración 0006 · Foto de perfil de los profesionales
-- =============================================================================
-- Agrega `profesionales.foto`: enlace (URL http/https) a la foto de perfil del profesional. Es opcional (NULL = el front
-- muestra las iniciales). Como en productos y Experiencias, las fotos van por enlace: no hay subida de archivos.
--
-- Reglas de esta migración
--   * Aditiva: columna NULL sin default; no toca datos existentes. Puede correr antes o después de la 0100.
--   * El formato (http/https) y el largo (<= 500) los valida el servicio; la base solo impone un CHECK mínimo igual.
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

ALTER TABLE profesionales ADD COLUMN foto text;
ALTER TABLE profesionales
  ADD CONSTRAINT profesionales_foto_check
  CHECK (foto IS NULL OR (foto ~ '^https?://' AND char_length(foto) <= 500));
