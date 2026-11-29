-- =============================================================================
-- Zu Agro · Migración 0007 · Catálogo propio por aliado: secciones de la tienda
-- =============================================================================
-- Cada aliado vendedor organiza su catálogo en SECCIONES propias («Concentrados», «Medicamentos», «Empaques»…) y asigna
-- cada producto a una (opcional). Las categorías globales del marketplace NO cambian: la sección es solo de la tienda.
--
--   * `catalogo_secciones`: id, aliado, nombre, orden y fechas. El nombre es único por tienda sin distinguir mayúsculas
--     (índice sobre lower(nombre)). El máximo por tienda (30) y la comparación sin tildes los impone el servicio.
--   * `productos.seccion_id`: NULL = «Otros productos». La FK compuesta (seccion_id, aliado_id) garantiza que un producto
--     solo pueda estar en una sección de SU tienda; al borrar la sección, el producto queda sin sección
--     (`ON DELETE SET NULL (seccion_id)`, PostgreSQL 15+), nunca se borra.
--
-- Reglas de esta migración
--   * Aditiva: tabla nueva y columna NULL sin default; no toca datos existentes. Corre antes de la 0100 congelada (que no
--     sabe nada de secciones: sus productos quedan sin sección) y la 0108 carga las secciones de demostración.
--   * La 0100.down vacía también `catalogo_secciones` (su TRUNCATE debe incluir toda tabla con FK a las de su lista).
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

CREATE TABLE catalogo_secciones (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aliado_id   uuid NOT NULL REFERENCES aliados (id) ON DELETE CASCADE,
  -- Recortado y de 2 a 40 caracteres (el servicio además colapsa los espacios internos).
  nombre      text NOT NULL CHECK (nombre = btrim(nombre) AND char_length(nombre) BETWEEN 2 AND 40),
  -- Posición en la vitrina (menor primero). Los huecos no importan: el orden se lee con ORDER BY orden, nombre.
  orden       integer NOT NULL DEFAULT 0 CHECK (orden >= 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  -- Destino de la FK compuesta de productos (sección de la misma tienda).
  CONSTRAINT catalogo_secciones_id_aliado_key UNIQUE (id, aliado_id)
);
CREATE UNIQUE INDEX catalogo_secciones_nombre_key ON catalogo_secciones (aliado_id, lower(nombre));
CREATE INDEX catalogo_secciones_aliado_orden_idx ON catalogo_secciones (aliado_id, orden);

-- El bloque DO de la 0001 solo recorrió las tablas que existían entonces: esta crea su propio trigger.
CREATE TRIGGER catalogo_secciones_set_updated_at BEFORE UPDATE ON catalogo_secciones
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE productos ADD COLUMN seccion_id uuid;
ALTER TABLE productos
  ADD CONSTRAINT productos_seccion_fk
  FOREIGN KEY (seccion_id, aliado_id) REFERENCES catalogo_secciones (id, aliado_id)
  ON DELETE SET NULL (seccion_id);
CREATE INDEX productos_seccion_idx ON productos (seccion_id) WHERE seccion_id IS NOT NULL;
