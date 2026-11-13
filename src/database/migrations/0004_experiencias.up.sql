-- =============================================================================
-- Zu-Agroo · Migración 0004 · Experiencias (agroturismo y turismo rural)
-- =============================================================================
-- Contrato: docs/contrato-experiencias.md (§1 roles, §2 modelo de datos). Crea el rol `anfitrion` y cuatro tablas:
--
--   * establecimientos         el negocio rural (finca, hospedaje, restaurante…). Lo administra su dueño (`usuario_id`,
--                              rol `anfitrion`) o el admin; el admin lo publica, suspende, verifica, destaca y le asigna plan.
--   * experiencias             lo que ofrece (cabalgata, hospedaje, taller…), con precio de referencia, horario y capacidad.
--   * experiencia_solicitudes  consultas de visitantes SIN cuenta (nombre, teléfono, fecha tentativa, personas, mensaje).
--   * establecimiento_eventos  medición anónima (vista del perfil, clic en WhatsApp o teléfono) para las cifras de 30 días.
--
-- Reglas de esta migración
--   * Aditiva: no toca datos existentes. Corre ANTES que la 0100 (datos de demostración, CONGELADA); la 0102 rellena la demo.
--   * Estados y vocabularios con CHECK sobre TEXT (como el resto del esquema), no ENUM.
--   * La invariante «un establecimiento publicado siempre está completo» (I1) la impone el servicio, no la base.
--   * Las tres tablas con `updated_at` crean su trigger *_set_updated_at (el bloque DO de la 0001 solo recorrió las que
--     existían entonces). `establecimiento_eventos` es solo-inserción y no lo lleva.
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Rol `anfitrion` (un usuario = un rol, como el resto) y sus permisos de diseño
-- -----------------------------------------------------------------------------

ALTER TABLE roles DROP CONSTRAINT roles_codigo_check;
ALTER TABLE roles ADD CONSTRAINT roles_codigo_check
  CHECK (codigo IN ('comprador', 'vendedor', 'admin', 'transportador', 'profesional', 'anfitrion'));

INSERT INTO roles (codigo, nombre, descripcion) VALUES
  ('anfitrion', 'Anfitrión de experiencias', 'Administra su establecimiento rural, sus experiencias y las solicitudes de visitantes (agroturismo).')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO permisos (codigo, descripcion) VALUES
  ('experiencias.gestionar', 'Administrar el establecimiento, las experiencias y las solicitudes propias.'),
  ('experiencias.moderar',   'Publicar, suspender, verificar y destacar establecimientos de experiencias.')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM (VALUES
  ('anfitrion', 'catalogo.ver'), ('anfitrion', 'experiencias.gestionar'),
  ('admin',     'experiencias.moderar')
) AS v(rol, permiso)
JOIN roles r ON r.codigo = v.rol
JOIN permisos p ON p.codigo = v.permiso
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Establecimientos
-- -----------------------------------------------------------------------------

CREATE TABLE establecimientos (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Dueño (usuario con rol `anfitrion`). NULL = lo creó el admin y aún no tiene dueño. UNIQUE admite varios NULL.
  usuario_id        uuid          UNIQUE REFERENCES usuarios(id),
  -- Estable: no cambia si se renombra el establecimiento.
  slug              text          NOT NULL UNIQUE,
  nombre            text          NOT NULL,
  tipo              text          NOT NULL DEFAULT 'finca_productiva',
  resumen           text          NOT NULL DEFAULT '',
  descripcion       text          NOT NULL DEFAULT '',
  municipio_id      uuid          NOT NULL REFERENCES municipios(id),
  -- Vereda, finca o punto de referencia (texto libre).
  direccion         text          NOT NULL DEFAULT '',
  lat               numeric(9,6),
  lng               numeric(9,6),
  -- Canales públicos de contacto (es un negocio que se promociona). `whatsapp` solo con dígitos: 573XXXXXXXXX.
  telefono          text,
  whatsapp          text,
  -- Correo donde el dueño recibe avisos. No se publica.
  email_contacto    text,
  sitio_web         text,
  instagram         text,
  horario_atencion  text          NOT NULL DEFAULT '',
  servicios         text[]        NOT NULL DEFAULT '{}',
  imagen            text,
  galeria           text[]        NOT NULL DEFAULT '{}',
  -- Precios, condiciones, restricciones y responsabilidades (obligatorio para publicar).
  condiciones       text          NOT NULL DEFAULT '',
  -- Zonas autorizadas y protocolos de bioseguridad (obligatorio en fincas productivas).
  bioseguridad      text          NOT NULL DEFAULT '',
  -- Tienda del marketplace vinculada («compra sus productos»).
  aliado_id         uuid          REFERENCES aliados(id) ON DELETE SET NULL,
  -- En esta entrega `plan` y `destacado` son etiquetas del admin (sin cobros) que pesan en el orden del catálogo.
  plan              text          NOT NULL DEFAULT 'gratis',
  destacado         boolean       NOT NULL DEFAULT false,
  -- «Información validada por Zu-Agroo»: NO equivale a una certificación oficial.
  verificado        boolean       NOT NULL DEFAULT false,
  verificado_en     timestamptz,
  estado            text          NOT NULL DEFAULT 'pendiente',
  motivo_suspension text,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT establecimientos_tipo_check
    CHECK (tipo IN ('finca_productiva', 'hospedaje_rural', 'recreacion_naturaleza', 'gastronomia_cultura', 'familiar_educativa')),
  CONSTRAINT establecimientos_plan_check CHECK (plan IN ('gratis', 'basico', 'premium')),
  CONSTRAINT establecimientos_estado_check CHECK (estado IN ('pendiente', 'publicado', 'suspendido')),
  CONSTRAINT establecimientos_coordenadas_check
    CHECK ((lat IS NULL) = (lng IS NULL) AND (lat IS NULL OR (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180))),
  CONSTRAINT establecimientos_whatsapp_check CHECK (whatsapp IS NULL OR whatsapp ~ '^573[0-9]{9}$'),
  CONSTRAINT establecimientos_verificado_en_coherente CHECK (verificado OR verificado_en IS NULL),
  CONSTRAINT establecimientos_motivo_coherente CHECK (estado = 'suspendido' OR motivo_suspension IS NULL),
  CONSTRAINT establecimientos_servicios_maximo CHECK (cardinality(servicios) <= 12),
  CONSTRAINT establecimientos_galeria_maximo CHECK (cardinality(galeria) <= 12)
);

CREATE TRIGGER establecimientos_set_updated_at BEFORE UPDATE ON establecimientos
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Catálogo público: solo los publicados, filtrados por municipio o tipo.
CREATE INDEX establecimientos_estado_idx ON establecimientos (estado);
CREATE INDEX establecimientos_municipio_idx ON establecimientos (municipio_id);
CREATE INDEX establecimientos_tipo_idx ON establecimientos (tipo);
CREATE INDEX establecimientos_aliado_idx ON establecimientos (aliado_id) WHERE aliado_id IS NOT NULL;

COMMENT ON TABLE establecimientos IS 'Establecimiento rural de Zu-Agroo Experiencias. Visible al público solo si estado = publicado (y completo: invariante I1 del servicio).';
COMMENT ON COLUMN establecimientos.usuario_id IS 'Dueño (rol anfitrion). NULL si lo creó el admin y aún no tiene dueño.';
COMMENT ON COLUMN establecimientos.verificado IS 'Información validada por Zu-Agroo. NO equivale a una certificación oficial.';
COMMENT ON COLUMN establecimientos.plan IS 'Nivel de membresía (gratis, basico, premium). Etiqueta del admin sin cobros; pesa en el orden del catálogo.';

-- -----------------------------------------------------------------------------
-- 3. Experiencias
-- -----------------------------------------------------------------------------

CREATE TABLE experiencias (
  id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  establecimiento_id uuid          NOT NULL REFERENCES establecimientos(id) ON DELETE CASCADE,
  titulo             text          NOT NULL,
  categoria          text          NOT NULL,
  resumen            text          NOT NULL DEFAULT '',
  descripcion        text          NOT NULL DEFAULT '',
  -- Precio de referencia en COP por `unidad_precio`. NULL = «consultar».
  precio             numeric(14,2),
  unidad_precio      text          NOT NULL DEFAULT 'persona',
  duracion_minutos   integer,
  capacidad_maxima   integer       NOT NULL DEFAULT 10,
  edad_minima        smallint,
  dias               text[]        NOT NULL DEFAULT '{}',
  hora_inicio        time,
  hora_fin           time,
  incluye            text[]        NOT NULL DEFAULT '{}',
  no_incluye         text[]        NOT NULL DEFAULT '{}',
  recomendaciones    text          NOT NULL DEFAULT '',
  imagen             text,
  galeria            text[]        NOT NULL DEFAULT '{}',
  video_url          text,
  promocion          text,
  promocion_hasta    date,
  -- Visible en el catálogo (el dueño la puede ocultar).
  activa             boolean       NOT NULL DEFAULT true,
  destacada          boolean       NOT NULL DEFAULT false,
  orden              integer       NOT NULL DEFAULT 0,
  created_at         timestamptz   NOT NULL DEFAULT now(),
  updated_at         timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT experiencias_categoria_check
    CHECK (categoria IN ('hospedaje', 'camping', 'recorrido_finca', 'cabalgata', 'senderismo', 'pesca', 'aire_libre', 'gastronomia', 'taller', 'educativa')),
  CONSTRAINT experiencias_unidad_precio_check CHECK (unidad_precio IN ('persona', 'noche', 'grupo')),
  CONSTRAINT experiencias_precio_check CHECK (precio IS NULL OR (precio >= 0 AND precio <= 50000000)),
  CONSTRAINT experiencias_duracion_check CHECK (duracion_minutos IS NULL OR duracion_minutos BETWEEN 15 AND 2880),
  CONSTRAINT experiencias_capacidad_check CHECK (capacidad_maxima BETWEEN 1 AND 500),
  CONSTRAINT experiencias_edad_minima_check CHECK (edad_minima IS NULL OR edad_minima BETWEEN 0 AND 99),
  CONSTRAINT experiencias_dias_validos
    CHECK (dias <@ ARRAY['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom']::text[] AND cardinality(dias) <= 7),
  CONSTRAINT experiencias_horario_check
    CHECK ((hora_inicio IS NULL) = (hora_fin IS NULL) AND (hora_inicio IS NULL OR hora_fin > hora_inicio)),
  CONSTRAINT experiencias_listas_maximo
    CHECK (cardinality(incluye) <= 15 AND cardinality(no_incluye) <= 15 AND cardinality(galeria) <= 8)
);

CREATE TRIGGER experiencias_set_updated_at BEFORE UPDATE ON experiencias
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX experiencias_establecimiento_idx ON experiencias (establecimiento_id, activa);
CREATE INDEX experiencias_categoria_idx ON experiencias (categoria);

COMMENT ON COLUMN experiencias.precio IS 'Precio de referencia en COP por unidad_precio; NULL = consultar. No es una tarifa en firme.';
COMMENT ON COLUMN experiencias.activa IS 'false = el dueño la ocultó del catálogo.';

-- -----------------------------------------------------------------------------
-- 4. Solicitudes de visitantes (sin cuenta)
-- -----------------------------------------------------------------------------

CREATE TABLE experiencia_solicitudes (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  establecimiento_id uuid        NOT NULL REFERENCES establecimientos(id) ON DELETE CASCADE,
  -- Si borran la experiencia, la solicitud conserva su texto y esto pasa a NULL.
  experiencia_id     uuid        REFERENCES experiencias(id) ON DELETE SET NULL,
  nombre             text        NOT NULL,
  telefono           text        NOT NULL,
  email              text,
  fecha_tentativa    date,
  num_personas       integer     NOT NULL,
  mensaje            text        NOT NULL DEFAULT '',
  -- Siempre true: sin autorización de datos no se guarda la solicitud.
  acepta_datos       boolean     NOT NULL,
  estado             text        NOT NULL DEFAULT 'nueva',
  -- Apuntes internos de quien gestiona la solicitud; el visitante nunca los ve.
  nota_interna       text        NOT NULL DEFAULT '',
  atendida_en        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT experiencia_solicitudes_estado_check CHECK (estado IN ('nueva', 'atendida', 'descartada')),
  CONSTRAINT experiencia_solicitudes_personas_check CHECK (num_personas BETWEEN 1 AND 500),
  CONSTRAINT experiencia_solicitudes_acepta_check CHECK (acepta_datos)
);

CREATE TRIGGER experiencia_solicitudes_set_updated_at BEFORE UPDATE ON experiencia_solicitudes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX experiencia_solicitudes_establecimiento_idx ON experiencia_solicitudes (establecimiento_id, estado, created_at DESC);
CREATE INDEX experiencia_solicitudes_experiencia_idx ON experiencia_solicitudes (experiencia_id) WHERE experiencia_id IS NOT NULL;

COMMENT ON TABLE experiencia_solicitudes IS 'Consultas de visitantes sin cuenta. Guarda datos personales con su autorización (acepta_datos); solo las ven el dueño y el admin.';

-- -----------------------------------------------------------------------------
-- 5. Eventos de interés (anónimos, solo-inserción): alimentan las cifras de 30 días
-- -----------------------------------------------------------------------------

CREATE TABLE establecimiento_eventos (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  establecimiento_id uuid        NOT NULL REFERENCES establecimientos(id) ON DELETE CASCADE,
  tipo               text        NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT establecimiento_eventos_tipo_check CHECK (tipo IN ('vista', 'whatsapp', 'telefono'))
);

CREATE INDEX establecimiento_eventos_establecimiento_idx ON establecimiento_eventos (establecimiento_id, created_at DESC);

COMMENT ON TABLE establecimiento_eventos IS 'Un evento anónimo por vista del perfil o clic en un canal. No guarda IP ni datos del visitante.';
