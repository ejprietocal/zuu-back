-- =============================================================================
-- Zu-Agroo · Migración 0002 · Auditoría de la aprobación de tiendas (aliados)
-- =============================================================================
-- El panel de administración muestra cuándo se aprobó una tienda y, si está suspendida, desde cuándo y por qué
-- (`AliadoAuditado` del front). Eran datos sin dónde guardarse.
--
-- Cambio puramente aditivo: columnas NULL, sin restricciones nuevas (el seed puede restaurar el estado de una tienda sin
-- chocar con estos campos; la API solo los expone mientras corresponden al estado actual).
-- =============================================================================

ALTER TABLE aliados
  ADD COLUMN aprobado_en       timestamptz,
  ADD COLUMN suspendido_en     timestamptz,
  ADD COLUMN motivo_suspension text;

COMMENT ON COLUMN aliados.aprobado_en       IS 'Cuándo el administrador aprobó la tienda (NULL si nunca se aprobó por la API).';
COMMENT ON COLUMN aliados.suspendido_en     IS 'Cuándo se suspendió (solo significativo mientras estado = suspendido).';
COMMENT ON COLUMN aliados.motivo_suspension IS 'Motivo escrito por el administrador al suspender (solo significativo mientras estado = suspendido).';
