-- =============================================================================
-- Zu-Agroo · Migración 0005 · Membresías
-- =============================================================================
-- Contrato: docs/contrato-membresias.md (§1 modelo de datos, §2 reglas). Zu-Agroo deja de cobrar comisión por pedido: el
-- único ingreso es una membresía mensual que pagan quienes ofrecen algo en la plataforma (vendedores, anfitriones,
-- profesionales y transportadores). El admin parametriza los niveles; el pago lo registra a mano.
--
--   * membresia_config   una sola fila: rango de precios (19.900 a 39.900) e interruptor `exigir_membresia`.
--   * membresia_planes   los niveles: precio, roles a los que aplica, prioridad, insignia y límites.
--   * membresias         una solicitud o membresía de un usuario con un plan (estado almacenado: solicitada, activa,
--                        rechazada, cancelada; «vencida» se deriva de `vence_en`).
--   * membresia_pagos    cada pago registrado por el admin (extiende la vigencia).
--
-- Para que cada módulo (aliados, productos, experiencias, profesionales) aplique visibilidad, prioridad e insignia con la
-- misma regla, la migración deja una vista y cuatro funciones SQL (§2 R7 del contrato):
--
--   v_membresia_vigente(usuario_id, …)   la membresía `activa` cuya vigencia no ha vencido (día de America/Bogota)
--   membresia_exigida()                  ¿está activo el interruptor `exigir_membresia`?
--   membresia_expone(usuario_id)         ¿su tienda/establecimiento/ficha puede salir en listados públicos?
--                                        true si no hay dueño (lo administra Zu-Agroo), si no se exige membresía o si
--                                        el dueño tiene una vigente
--   membresia_prioridad(usuario_id)      prioridad del plan vigente (0 si no se exige, no hay dueño o no hay membresía)
--   membresia_destacada(usuario_id)      insignia «Destacado» del plan vigente (false en los mismos casos)
--
-- Reglas de esta migración
--   * Aditiva: no toca datos existentes. Corre ANTES que la 0100 (datos de demostración, CONGELADA); la 0104 rellena la demo.
--   * Estados y vocabularios con CHECK sobre TEXT (como el resto del esquema), no ENUM.
--   * Una sola membresía `activa` y una sola `solicitada` por usuario (índices únicos parciales).
--   * El rango de precios y los demás topes de negocio los valida el servicio (el rango es editable); la base solo impone
--     coherencia (precios >= 0, máximo >= mínimo).
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Permisos de diseño
-- -----------------------------------------------------------------------------

INSERT INTO permisos (codigo, descripcion) VALUES
  ('membresias.solicitar', 'Solicitar y consultar la propia membresía.'),
  ('membresias.gestionar', 'Parametrizar planes, aprobar membresías y registrar pagos.')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM (VALUES
  ('vendedor',      'membresias.solicitar'),
  ('anfitrion',     'membresias.solicitar'),
  ('profesional',   'membresias.solicitar'),
  ('transportador', 'membresias.solicitar'),
  ('admin',         'membresias.gestionar')
) AS v(rol, permiso)
JOIN roles r ON r.codigo = v.rol
JOIN permisos p ON p.codigo = v.permiso
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Configuración general (una sola fila)
-- -----------------------------------------------------------------------------

CREATE TABLE membresia_config (
  id               smallint      PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  precio_minimo    numeric(14,2) NOT NULL DEFAULT 19900 CHECK (precio_minimo >= 0),
  precio_maximo    numeric(14,2) NOT NULL DEFAULT 39900,
  -- true: sin membresía activa la tienda, el establecimiento o la ficha no sale en los listados públicos y se aplican
  -- prioridad, insignia y límites. false: nada de eso (todo visible, sin límites).
  exigir_membresia boolean       NOT NULL DEFAULT true,
  updated_at       timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT membresia_config_rango_check CHECK (precio_maximo >= precio_minimo)
);
INSERT INTO membresia_config (id) VALUES (1);

CREATE TRIGGER membresia_config_set_updated_at BEFORE UPDATE ON membresia_config
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Planes (niveles de membresía)
-- -----------------------------------------------------------------------------

CREATE TABLE membresia_planes (
  id                   uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Estable: se genera del nombre y no cambia.
  codigo               text          NOT NULL UNIQUE,
  nombre               text          NOT NULL,
  descripcion          text          NOT NULL DEFAULT '',
  precio_mensual       numeric(14,2) NOT NULL CHECK (precio_mensual >= 0),
  -- Roles que pueden solicitarlo (al menos uno).
  roles                text[]        NOT NULL
                       CHECK (cardinality(roles) >= 1
                              AND roles <@ ARRAY['vendedor', 'anfitrion', 'profesional', 'transportador']::text[]),
  -- 0 a 100; mayor = sale antes en los listados.
  prioridad            smallint      NOT NULL DEFAULT 0 CHECK (prioridad BETWEEN 0 AND 100),
  destacado            boolean       NOT NULL DEFAULT false,
  -- Publicaciones activas a la vez (productos, experiencias o servicios). NULL = sin límite.
  limite_publicaciones integer       CHECK (limite_publicaciones IS NULL OR limite_publicaciones >= 1),
  -- Fotos de galería (establecimiento y experiencia). NULL = sin límite propio.
  limite_fotos         integer       CHECK (limite_fotos IS NULL OR limite_fotos >= 1),
  permite_video        boolean       NOT NULL DEFAULT false,
  -- Un plan inactivo no se puede solicitar; las membresías que ya lo tienen siguen vigentes. Nunca se borra.
  activo               boolean       NOT NULL DEFAULT true,
  orden                integer       NOT NULL DEFAULT 0,
  created_at           timestamptz   NOT NULL DEFAULT now(),
  updated_at           timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX membresia_planes_activo_idx ON membresia_planes (activo, orden);

CREATE TRIGGER membresia_planes_set_updated_at BEFORE UPDATE ON membresia_planes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Membresías (solicitudes y vigencias)
-- -----------------------------------------------------------------------------

CREATE TABLE membresias (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id        uuid          NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  plan_id           uuid          NOT NULL REFERENCES membresia_planes(id),
  -- «vencida» NO se almacena: es una `activa` con `vence_en` anterior a hoy.
  estado            text          NOT NULL CHECK (estado IN ('solicitada', 'activa', 'rechazada', 'cancelada')),
  mensaje_solicitud text          NOT NULL DEFAULT '',
  -- Copia del precio del plan al aprobar; NULL mientras solo sea una solicitud.
  precio_mensual    numeric(14,2) CHECK (precio_mensual IS NULL OR precio_mensual >= 0),
  solicitada_en     timestamptz   NOT NULL DEFAULT now(),
  inicio_en         date,
  -- Último día vigente (inclusive).
  vence_en          date,
  aprobada_en       timestamptz,
  -- Motivo del rechazo o de la cancelación.
  motivo            text,
  nota_admin        text          NOT NULL DEFAULT '',
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT membresias_activa_completa_check
    CHECK (estado <> 'activa' OR (inicio_en IS NOT NULL AND vence_en IS NOT NULL AND precio_mensual IS NOT NULL)),
  CONSTRAINT membresias_vigencia_check CHECK (inicio_en IS NULL OR vence_en IS NULL OR vence_en >= inicio_en)
);
CREATE UNIQUE INDEX membresias_una_activa_uk ON membresias (usuario_id) WHERE estado = 'activa';
CREATE UNIQUE INDEX membresias_una_solicitada_uk ON membresias (usuario_id) WHERE estado = 'solicitada';
CREATE INDEX membresias_estado_idx ON membresias (estado);
CREATE INDEX membresias_plan_idx ON membresias (plan_id);
CREATE INDEX membresias_vence_idx ON membresias (vence_en) WHERE estado = 'activa';

CREATE TRIGGER membresias_set_updated_at BEFORE UPDATE ON membresias
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Pagos (los registra el admin; solo inserción)
-- -----------------------------------------------------------------------------

CREATE TABLE membresia_pagos (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  membresia_id   uuid          NOT NULL REFERENCES membresias(id) ON DELETE CASCADE,
  monto          numeric(14,2) NOT NULL CHECK (monto >= 0),
  meses          smallint      NOT NULL CHECK (meses BETWEEN 1 AND 24),
  metodo         text          NOT NULL CHECK (metodo IN ('transferencia', 'nequi', 'daviplata', 'efectivo', 'cortesia', 'otro')),
  referencia     text          NOT NULL DEFAULT '',
  -- Día en que se pagó (no necesariamente el de registro).
  pagado_en      date          NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Bogota')::date),
  periodo_desde  date          NOT NULL,
  periodo_hasta  date          NOT NULL,
  -- Administrador que lo registró. SET NULL: el pago sobrevive aunque se borre al usuario.
  registrado_por uuid          REFERENCES usuarios(id) ON DELETE SET NULL,
  created_at     timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT membresia_pagos_periodo_check CHECK (periodo_hasta >= periodo_desde),
  -- Un periodo de cortesía es un pago de monto cero.
  CONSTRAINT membresia_pagos_cortesia_check CHECK (metodo <> 'cortesia' OR monto = 0)
);
CREATE INDEX membresia_pagos_membresia_idx ON membresia_pagos (membresia_id);
CREATE INDEX membresia_pagos_pagado_idx ON membresia_pagos (pagado_en);

-- -----------------------------------------------------------------------------
-- 6. Vista y funciones de exposición (las usan todos los módulos con listados públicos)
-- -----------------------------------------------------------------------------

CREATE VIEW v_membresia_vigente AS
SELECT
  m.usuario_id,
  m.id                   AS membresia_id,
  m.plan_id,
  p.nombre               AS plan_nombre,
  p.prioridad,
  p.destacado,
  p.limite_publicaciones,
  p.limite_fotos,
  p.permite_video,
  m.precio_mensual,
  m.inicio_en,
  m.vence_en
FROM membresias m
JOIN membresia_planes p ON p.id = m.plan_id
WHERE m.estado = 'activa'
  AND m.vence_en >= ((now() AT TIME ZONE 'America/Bogota')::date);

CREATE FUNCTION membresia_exigida() RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT COALESCE((SELECT exigir_membresia FROM membresia_config WHERE id = 1), false) $$;

-- Sin dueño (p_usuario NULL) lo administra Zu-Agroo: exento, visible, sin prioridad ni insignia.
CREATE FUNCTION membresia_expone(p_usuario uuid) RETURNS boolean
  LANGUAGE sql STABLE
  AS $$
    SELECT p_usuario IS NULL
        OR NOT membresia_exigida()
        OR EXISTS (SELECT 1 FROM v_membresia_vigente v WHERE v.usuario_id = p_usuario)
  $$;

CREATE FUNCTION membresia_prioridad(p_usuario uuid) RETURNS integer
  LANGUAGE sql STABLE
  AS $$
    SELECT CASE
      WHEN p_usuario IS NULL OR NOT membresia_exigida() THEN 0
      ELSE COALESCE((SELECT v.prioridad FROM v_membresia_vigente v WHERE v.usuario_id = p_usuario), 0)
    END
  $$;

CREATE FUNCTION membresia_destacada(p_usuario uuid) RETURNS boolean
  LANGUAGE sql STABLE
  AS $$
    SELECT CASE
      WHEN p_usuario IS NULL OR NOT membresia_exigida() THEN false
      ELSE COALESCE((SELECT v.destacado FROM v_membresia_vigente v WHERE v.usuario_id = p_usuario), false)
    END
  $$;
