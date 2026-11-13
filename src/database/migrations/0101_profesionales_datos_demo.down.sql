-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0101 · Datos de demostración de profesionales
-- =============================================================================
-- No hace nada a propósito. La 0101 solo completa filas que la 0100 dejó con los campos nuevos vacíos, y en las bases ya
-- desplegadas esas mismas filas las completó la 0003: no existe un «estado anterior» al que volver sin perder datos.
-- Para quitar los datos de demostración revierte también la 0100 (vacía las tablas de negocio); para quitar el
-- esquema nuevo, la 0003.
-- =============================================================================

SELECT 1;
