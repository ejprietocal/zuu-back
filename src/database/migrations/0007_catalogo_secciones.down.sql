-- =============================================================================
-- Zu Agro · Reversión de la migración 0007 · Secciones del catálogo de cada tienda
-- =============================================================================
-- Quita `productos.seccion_id` (los productos quedan como antes, sin sección) y la tabla `catalogo_secciones`
-- (se pierden las secciones que hayan creado las tiendas). Los productos no se borran.
-- =============================================================================

ALTER TABLE productos DROP CONSTRAINT IF EXISTS productos_seccion_fk;
DROP INDEX IF EXISTS productos_seccion_idx;
ALTER TABLE productos DROP COLUMN IF EXISTS seccion_id;
DROP TABLE IF EXISTS catalogo_secciones;
