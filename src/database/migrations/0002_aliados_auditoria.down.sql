-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0002
-- Quita las columnas de auditoría de aprobación/suspensión de aliados.
-- =============================================================================

ALTER TABLE aliados
  DROP COLUMN IF EXISTS motivo_suspension,
  DROP COLUMN IF EXISTS suspendido_en,
  DROP COLUMN IF EXISTS aprobado_en;
