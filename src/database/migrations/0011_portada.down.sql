-- =============================================================================
-- Zu Agro · Reversión de la migración 0011 · Carrusel de la portada
-- =============================================================================
-- Quita las tres tablas del carrusel: se pierden la configuración, las diapositivas y las fotos subidas por el administrador
-- (y la secuencia de versiones de las fotos, que es de `portada_slide_imagenes`).
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

DROP TABLE IF EXISTS portada_slide_imagenes;
DROP SEQUENCE IF EXISTS portada_slide_imagenes_version_seq;
DROP TABLE IF EXISTS portada_slides;
DROP TABLE IF EXISTS portada_config;
