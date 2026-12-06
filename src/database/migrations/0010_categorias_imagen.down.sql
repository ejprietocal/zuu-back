-- =============================================================================
-- Zu Agro · Reversión de la migración 0010 · Foto de las categorías del marketplace
-- =============================================================================
-- Quita la tabla `categoria_imagenes` (se pierden las fotos subidas por el administrador), su secuencia de versiones y la columna
-- `categorias.imagen` (se pierden los enlaces). Las categorías no se borran.
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

DROP TABLE IF EXISTS categoria_imagenes;
DROP SEQUENCE IF EXISTS categoria_imagenes_version_seq;
ALTER TABLE categorias DROP CONSTRAINT IF EXISTS categorias_imagen_check;
ALTER TABLE categorias DROP COLUMN IF EXISTS imagen;
