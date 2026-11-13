-- =============================================================================
-- Zu-Agroo · Migración 0105 · Experiencias sin plan ni destacado manuales
-- =============================================================================
-- Contrato: docs/contrato-membresias.md (§4). El plan fijo de Experiencias (`gratis`, `basico`, `premium`) y los
-- «destacados» que ponía el admin a mano desaparecen: la exposición ahora la define la membresía del dueño (planes que el
-- admin parametriza; ver 0005_membresias):
--
--   * establecimientos.plan        el nivel sale de la membresía vigente del dueño (v_membresia_vigente.plan_nombre).
--   * establecimientos.destacado   la insignia «Destacado» sale del plan (membresia_destacada(usuario_id)).
--   * experiencias.destacada       sin destacado manual por experiencia.
--
-- Reglas de esta migración
--   * Corre DESPUÉS de la 0102 (datos de demostración de Experiencias), que todavía inserta estas columnas. En una base nueva
--     sin demo (INCLUIR_DATOS_DEMO=false) las tablas están vacías y el efecto es el mismo.
--   * Al borrar la columna `plan` se va con ella su CHECK (establecimientos_plan_check) y su COMMENT; ningún índice las usaba.
--   * Es destructiva solo para esas tres columnas (etiquetas sin cobro). El `.down` las repone con sus valores por defecto:
--     no recupera lo que tenían (gratis / false).
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

ALTER TABLE establecimientos
  DROP COLUMN plan,
  DROP COLUMN destacado;

ALTER TABLE experiencias
  DROP COLUMN destacada;
