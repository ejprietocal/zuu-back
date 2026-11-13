-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0004 · Experiencias
-- =============================================================================
-- Quita lo que creó 0004_experiencias.up.sql, en orden inverso de dependencias.
-- ¡Se pierden los establecimientos, experiencias, solicitudes y eventos! Los usuarios con rol `anfitrion` pierden ese rol
-- (y quedan sin rol hasta que el admin les asigne otro).
--
-- Con la 0100 aplicada, `npm run migration:revert` revierte primero la 0102, la 0101 y la 0100 (que vacía las tablas de
-- negocio): la 0004 queda para un revert posterior.
-- =============================================================================

DROP TABLE IF EXISTS establecimiento_eventos;
DROP TABLE IF EXISTS experiencia_solicitudes;
DROP TABLE IF EXISTS experiencias;
DROP TABLE IF EXISTS establecimientos;

DELETE FROM roles_permisos WHERE rol_id IN (SELECT id FROM roles WHERE codigo = 'anfitrion')
  OR permiso_id IN (SELECT id FROM permisos WHERE codigo IN ('experiencias.gestionar', 'experiencias.moderar'));
DELETE FROM permisos WHERE codigo IN ('experiencias.gestionar', 'experiencias.moderar');
DELETE FROM usuarios_roles WHERE rol_id IN (SELECT id FROM roles WHERE codigo = 'anfitrion');
DELETE FROM roles WHERE codigo = 'anfitrion';

ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_codigo_check;
ALTER TABLE roles ADD CONSTRAINT roles_codigo_check
  CHECK (codigo IN ('comprador', 'vendedor', 'admin', 'transportador', 'profesional'));
