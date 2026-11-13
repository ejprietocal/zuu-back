-- =============================================================================
-- Zu-Agroo · Migración 0103 · Retiro de comisiones y liquidaciones
-- =============================================================================
-- Zu-Agroo deja de cobrar comisión por pedido: el único ingreso pasa a ser la membresía mensual
-- (ver docs/contrato-membresias.md). Esta migración borra por completo lo que existía para las comisiones:
--
--   * Tablas `comisiones`, `liquidaciones` y `comision_config` (con sus datos, índices y triggers).
--   * Permisos `comisiones.*` y sus filas en `roles_permisos`.
--   * La palabra «comisiones» en la descripción de los roles vendedor y admin.
--
-- Por qué número 0103: tiene que correr DESPUÉS de la 0100 (datos de demostración), que está congelada y todavía inserta
-- en esas tablas. En una base nueva con demostración: 0001…0004, 0005…, 0100 (inserta comisiones), 0101, 0102, 0103
-- (las borra). Con INCLUIR_DATOS_DEMO=false las tablas están vacías y simplemente se eliminan. No se edita ningún
-- `.up.sql` ya aplicado: la 0001 sigue creando las tablas y esta migración las quita.
--
-- Reversión: el `.down` recrea las tres tablas VACÍAS (el mismo DDL de la 0001) y devuelve los permisos y las
-- descripciones. Los datos no se recuperan. Así la reversión encadenada (0103 → … → 0100 → 0001) sigue funcionando: la
-- `0100_datos_demo.down.sql` hace TRUNCATE de esas tablas y las necesita presentes.
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

-- 1. Tablas (el orden importa: `comisiones` referencia a `liquidaciones`). Los triggers `*_set_updated_at` y los
--    índices caen con cada tabla.
DROP TABLE IF EXISTS comisiones;
DROP TABLE IF EXISTS liquidaciones;
DROP TABLE IF EXISTS comision_config;

-- 2. Permisos de comisiones.
DELETE FROM roles_permisos
WHERE permiso_id IN (SELECT id FROM permisos WHERE codigo LIKE 'comisiones.%');
DELETE FROM permisos WHERE codigo LIKE 'comisiones.%';

-- 3. Descripciones de roles (solo si siguen siendo las de la 0001: no se pisan textos que alguien haya cambiado).
UPDATE roles
SET descripcion = 'Administra la tienda (aliado): productos, inventario y pedidos.'
WHERE codigo = 'vendedor'
  AND descripcion = 'Administra la tienda (aliado): productos, inventario, pedidos y comisiones.';

UPDATE roles
SET descripcion = 'Equipo de Zu-Agroo: aprueba aliados y audita operaciones.'
WHERE codigo = 'admin'
  AND descripcion = 'Equipo de Zu-Agroo: aprueba aliados, configura comisiones y audita operaciones.';
