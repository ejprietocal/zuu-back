-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0105 · Experiencias sin plan ni destacado manuales
-- =============================================================================
-- Repone las columnas que quitó 0105_experiencias_sin_plan.up.sql con sus valores por defecto (`gratis` y `false`): los
-- valores que tenían antes NO se recuperan (el plan y el destacado ahora salen de la membresía del dueño).
-- =============================================================================

ALTER TABLE establecimientos
  ADD COLUMN plan      text    NOT NULL DEFAULT 'gratis',
  ADD COLUMN destacado boolean NOT NULL DEFAULT false;

ALTER TABLE establecimientos
  ADD CONSTRAINT establecimientos_plan_check CHECK (plan IN ('gratis', 'basico', 'premium'));

COMMENT ON COLUMN establecimientos.plan IS 'Nivel de membresía (gratis, basico, premium). Etiqueta del admin sin cobros; pesa en el orden del catálogo.';

ALTER TABLE experiencias
  ADD COLUMN destacada boolean NOT NULL DEFAULT false;
