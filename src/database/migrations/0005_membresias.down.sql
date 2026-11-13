-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0005 · Membresías
-- =============================================================================
-- Quita lo que creó 0005_membresias.up.sql, en orden inverso de dependencias.
-- ¡Se pierden los planes, las membresías, los pagos y la configuración!
-- =============================================================================

DROP FUNCTION IF EXISTS membresia_destacada(uuid);
DROP FUNCTION IF EXISTS membresia_prioridad(uuid);
DROP FUNCTION IF EXISTS membresia_expone(uuid);
DROP FUNCTION IF EXISTS membresia_exigida();
DROP VIEW IF EXISTS v_membresia_vigente;

DROP TABLE IF EXISTS membresia_pagos;
DROP TABLE IF EXISTS membresias;
DROP TABLE IF EXISTS membresia_planes;
DROP TABLE IF EXISTS membresia_config;

DELETE FROM roles_permisos WHERE permiso_id IN (SELECT id FROM permisos WHERE codigo IN ('membresias.solicitar', 'membresias.gestionar'));
DELETE FROM permisos WHERE codigo IN ('membresias.solicitar', 'membresias.gestionar');
