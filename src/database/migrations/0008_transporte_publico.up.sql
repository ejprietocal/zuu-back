-- =============================================================================
-- Zu Agro · Migración 0008 · Transporte y logística (directorio público y solicitudes de flete)
-- =============================================================================
-- Contrato: docs/contrato-transporte.md (§2 modelo de datos). Convierte `transportadores` (0001, solo diseño hasta ahora)
-- en el perfil público del directorio `/transporte` y agrega dos tablas:
--
--   * transportadores        + slug estable, tipo de vehículo (vocabulario), descripción, teléfono, WhatsApp, foto por
--                            enlace y verificación (`verificado`, `verificado_en`). `tipo_vehiculo` (texto libre de la 0001)
--                            queda como el detalle del vehículo («Chevrolet NHR con furgón»); `activo` es el interruptor del admin.
--   * transportador_zonas    zonas que cubre: un departamento completo (`municipio_id` NULL) o un municipio de ese departamento.
--   * flete_solicitudes      solicitudes de flete de visitantes SIN cuenta (nombre, teléfono, origen, destino, fecha, tipo de
--                            carga, peso aproximado y notas), con la bandeja del transportador (nueva → atendida | descartada).
--
-- Reglas de esta migración
--   * Aditiva: las columnas nuevas de `transportadores` son NULL o traen DEFAULT, porque en una base nueva la 0100 (CONGELADA)
--     corre DESPUÉS e inserta transportadores sin ellas. Por eso el `slug` lo pone un trigger cuando no viene.
--   * La visibilidad en el directorio NO se guarda: se deriva (cuenta activa con el rol, `activo`, perfil completo y
--     `membresia_expone(usuario_id)`, ver la 0005). La completitud la calcula el servicio y la consulta del directorio.
--   * La coherencia zona ↔ departamento (el municipio pertenece al departamento) la garantiza el servicio, que deriva el
--     departamento del municipio.
--   * `flete_solicitudes` tiene `updated_at` y crea su trigger *_set_updated_at; `transportador_zonas` no lo necesita.
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Perfil público en `transportadores`
-- -----------------------------------------------------------------------------

ALTER TABLE transportadores
  ADD COLUMN slug          text,
  ADD COLUMN vehiculo      text,
  ADD COLUMN descripcion   text NOT NULL DEFAULT '',
  ADD COLUMN telefono      text,
  ADD COLUMN whatsapp      text,
  ADD COLUMN foto          text,
  ADD COLUMN verificado    boolean NOT NULL DEFAULT false,
  ADD COLUMN verificado_en timestamptz;

-- El detalle libre del vehículo de la 0001 ahora es opcional para quien crea el perfil vacío.
ALTER TABLE transportadores ALTER COLUMN tipo_vehiculo SET DEFAULT '';

ALTER TABLE transportadores
  ADD CONSTRAINT transportadores_vehiculo_check CHECK (
    vehiculo IS NULL OR vehiculo IN ('motocarro', 'camioneta', 'camion_pequeno', 'turbo', 'camion_sencillo', 'doble_troque', 'tractomula')
  ),
  ADD CONSTRAINT transportadores_tipo_vehiculo_largo_check CHECK (char_length(tipo_vehiculo) <= 120),
  ADD CONSTRAINT transportadores_descripcion_check CHECK (char_length(descripcion) <= 1000),
  ADD CONSTRAINT transportadores_telefono_check CHECK (telefono IS NULL OR char_length(telefono) BETWEEN 7 AND 20),
  ADD CONSTRAINT transportadores_whatsapp_check CHECK (whatsapp IS NULL OR whatsapp ~ '^573[0-9]{9}$'),
  ADD CONSTRAINT transportadores_foto_check CHECK (foto IS NULL OR (foto ~ '^https?://' AND char_length(foto) <= 500)),
  ADD CONSTRAINT transportadores_verificado_coherente CHECK (verificado = (verificado_en IS NOT NULL));

COMMENT ON COLUMN transportadores.tipo_vehiculo IS 'Detalle libre del vehículo («Chevrolet NHR con furgón de estacas»). El tipo para filtrar es `vehiculo`.';
COMMENT ON COLUMN transportadores.vehiculo IS 'Tipo de vehículo (vocabulario cerrado del contrato de transporte, §3).';
COMMENT ON COLUMN transportadores.activo IS 'Interruptor del admin: false lo saca del directorio aunque esté completo y con membresía.';
COMMENT ON COLUMN transportadores.verificado IS 'Información validada por Zu Agro (insignia). No es una certificación oficial.';

-- Slug estable para la URL pública (/transporte/:slug): se deriva del nombre comercial al crear la fila y no cambia si se
-- renombra. Sin tildes ni símbolos; si ya existe, se le agrega -2, -3…
CREATE FUNCTION transportador_slug_base(nombre text) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    NULLIF(trim(BOTH '-' FROM left(regexp_replace(lower(unaccent(COALESCE(nombre, ''))), '[^a-z0-9]+', '-', 'g'), 61)), ''),
    'transportador'
  )
$$;

-- Primer slug libre para `nombre` (`base`, `base-2`, `base-3`…), sin contar la fila `propia`.
CREATE FUNCTION transportador_slug_libre(nombre text, propia uuid) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  base      text := transportador_slug_base(nombre);
  candidato text := base;
  n         integer := 1;
BEGIN
  WHILE EXISTS (SELECT 1 FROM transportadores t WHERE t.slug = candidato AND t.id IS DISTINCT FROM propia) LOOP
    n := n + 1;
    candidato := base || '-' || n;
  END LOOP;
  RETURN candidato;
END;
$$;

CREATE FUNCTION transportadores_asignar_slug() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    NEW.slug := transportador_slug_libre(NEW.nombre_comercial, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

-- Las filas que ya existían (una base desplegada con la 0100) reciben su slug en orden de creación.
DO $$
DECLARE
  fila record;
BEGIN
  FOR fila IN SELECT id, nombre_comercial FROM transportadores WHERE slug IS NULL ORDER BY created_at, id LOOP
    UPDATE transportadores SET slug = transportador_slug_libre(fila.nombre_comercial, fila.id) WHERE id = fila.id;
  END LOOP;
END
$$;

ALTER TABLE transportadores ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX transportadores_slug_uk ON transportadores (slug);

CREATE TRIGGER transportadores_slug BEFORE INSERT ON transportadores
  FOR EACH ROW EXECUTE FUNCTION transportadores_asignar_slug();

-- -----------------------------------------------------------------------------
-- 2. Zonas que cubre: un departamento completo o municipios sueltos
-- -----------------------------------------------------------------------------

CREATE TABLE transportador_zonas (
  transportador_id uuid NOT NULL REFERENCES transportadores(id) ON DELETE CASCADE,
  departamento_id  uuid NOT NULL REFERENCES departamentos(id),
  -- NULL = todo el departamento. Si viene, es un municipio de ese departamento (lo garantiza el servicio).
  municipio_id     uuid REFERENCES municipios(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transportador_zonas_uk UNIQUE NULLS NOT DISTINCT (transportador_id, departamento_id, municipio_id)
);
CREATE INDEX transportador_zonas_departamento_idx ON transportador_zonas (departamento_id);
CREATE INDEX transportador_zonas_municipio_idx ON transportador_zonas (municipio_id) WHERE municipio_id IS NOT NULL;

COMMENT ON TABLE transportador_zonas IS
  'Zonas de servicio de un transportador: (departamento, NULL) = todo el departamento; (departamento, municipio) = ese municipio.';

-- -----------------------------------------------------------------------------
-- 3. Solicitudes de flete de visitantes sin cuenta
-- -----------------------------------------------------------------------------

CREATE TABLE flete_solicitudes (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transportador_id     uuid NOT NULL REFERENCES transportadores(id) ON DELETE CASCADE,
  nombre               text NOT NULL CHECK (char_length(nombre) BETWEEN 2 AND 80),
  telefono             text NOT NULL CHECK (char_length(telefono) BETWEEN 7 AND 20),
  origen_municipio_id  uuid NOT NULL REFERENCES municipios(id),
  destino_municipio_id uuid NOT NULL REFERENCES municipios(id),
  -- Día tentativo del viaje (hora de Colombia).
  fecha                date NOT NULL,
  tipo_carga           text NOT NULL CHECK (
    tipo_carga IN ('animales_vivos', 'cosecha', 'concentrado_insumos', 'maquinaria_equipos', 'refrigerada', 'materiales', 'otra')
  ),
  peso_kg              integer CHECK (peso_kg BETWEEN 1 AND 100000),
  notas                text NOT NULL DEFAULT '' CHECK (char_length(notas) <= 1000),
  -- Autorización de tratamiento de datos (Ley 1581 de 2012): sin ella no se recibe la solicitud.
  acepta_datos         boolean NOT NULL CHECK (acepta_datos),
  estado               text NOT NULL DEFAULT 'nueva' CHECK (estado IN ('nueva', 'atendida', 'descartada')),
  nota_interna         text NOT NULL DEFAULT '' CHECK (char_length(nota_interna) <= 500),
  atendida_en          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT flete_solicitudes_atendida_coherente CHECK ((estado = 'nueva') = (atendida_en IS NULL))
);
CREATE INDEX flete_solicitudes_transportador_idx ON flete_solicitudes (transportador_id, created_at DESC);
CREATE INDEX flete_solicitudes_estado_idx ON flete_solicitudes (estado, created_at DESC);

CREATE TRIGGER flete_solicitudes_set_updated_at BEFORE UPDATE ON flete_solicitudes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE flete_solicitudes IS
  'Solicitudes de flete que dejan visitantes sin cuenta en el perfil público de un transportador. No es una reserva ni un pago.';
