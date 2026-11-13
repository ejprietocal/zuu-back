-- =============================================================================
-- Zu-Agroo · Migración 0003 · Profesionales del agro (Entrega 2A)
-- =============================================================================
-- Convierte las tablas «solo diseño» `profesionales` y `servicios` (0001) en el modelo que necesita el directorio
-- público y el panel del profesional, y agrega los municipios de atención y los eventos de contacto.
--
--   * profesionales: título, especialidad (código del catálogo cerrado), enfoques, experiencia, tarifa, teléfono,
--     disponibilidad (días, horas, modalidades), calificación, interruptor `activo` del admin, `verificado_en` y
--     `ficha_completa`. El estado de la ficha (incompleta / en_revision / publicada / desactivada) se DERIVA de
--     `activo`, `verificado` y `ficha_completa`: no se almacena.
--   * servicios: `unidad` y `orden`; `precio` pasa a NOT NULL DEFAULT 0. `activo` ahora significa «no dado de baja».
--   * profesional_municipios (nueva): municipios donde atiende visitas (FK al catálogo).
--   * profesional_contactos (nueva): un evento por contacto (teléfono, correo o WhatsApp); alimenta `contactosMes`.
--
-- Reglas de esta migración
--   * Aditiva: toda columna nueva es NULL o trae DEFAULT. Así la 0100 (datos de demostración, CONGELADA) sigue
--     aplicándose en una base nueva, donde corre DESPUÉS de esta.
--   * Rellena las filas que ya existan (las 8 profesionales y 16 servicios de la 0100 en las bases ya desplegadas). En una
--     base nueva con datos de demostración, la 0101_profesionales_datos_demo repite el mismo relleno después de la 0100.
--   * La columna histórica `profesionales.especialidad` (texto libre) se conserva como texto histórico: la API no la
--     lee ni la escribe. Solo recibe DEFAULT '' para poder crear fichas vacías.
--   * Las invariantes «verificado ⇒ ficha_completa» y «ficha_completa ⇒ datos mínimos» se imponen con un trigger
--     BEFORE UPDATE y no con CHECK: la 0100 inserta filas verificadas sin los campos nuevos y un CHECK la rompería.
--   * Las tablas nuevas no tienen updated_at (una es de unión y la otra es un registro de eventos inmutable, como
--     aliado_categorias y pedido_eventos), así que no necesitan el trigger set_updated_at() que el bloque DO de 0001 puso a
--     las tablas de entonces. profesionales y servicios ya lo tienen desde 0001.
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. profesionales: columnas nuevas
-- -----------------------------------------------------------------------------

-- Texto histórico de la 0001 (NOT NULL sin default): con default '' se pueden crear fichas vacías.
ALTER TABLE profesionales ALTER COLUMN especialidad SET DEFAULT '';

ALTER TABLE profesionales
  ADD COLUMN titulo              text          NOT NULL DEFAULT '',
  ADD COLUMN especialidad_codigo text,
  ADD COLUMN enfoques            text[]        NOT NULL DEFAULT '{}',
  ADD COLUMN experiencia_anios   smallint      NOT NULL DEFAULT 0,
  ADD COLUMN tarifa_consulta     numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN telefono            text          NOT NULL DEFAULT '',
  ADD COLUMN dias_atencion       text[]        NOT NULL DEFAULT '{}',
  ADD COLUMN hora_inicio         time          NOT NULL DEFAULT '08:00',
  ADD COLUMN hora_fin            time          NOT NULL DEFAULT '17:00',
  ADD COLUMN recibe_consultas    boolean       NOT NULL DEFAULT true,
  ADD COLUMN modalidades         text[]        NOT NULL DEFAULT '{visita,virtual}',
  ADD COLUMN calificacion        numeric(2,1)  NOT NULL DEFAULT 0,
  ADD COLUMN num_calificaciones  integer       NOT NULL DEFAULT 0,
  ADD COLUMN activo              boolean       NOT NULL DEFAULT true,
  ADD COLUMN verificado_en       timestamptz,
  ADD COLUMN ficha_completa      boolean       NOT NULL DEFAULT false;

ALTER TABLE profesionales
  ADD CONSTRAINT profesionales_especialidad_codigo_check
    CHECK (especialidad_codigo IN ('zootecnia', 'veterinaria', 'agronomia', 'piscicultura', 'ingenieria_agricola', 'administracion_agropecuaria')),
  ADD CONSTRAINT profesionales_experiencia_anios_check CHECK (experiencia_anios BETWEEN 0 AND 60),
  ADD CONSTRAINT profesionales_tarifa_consulta_check CHECK (tarifa_consulta BETWEEN 0 AND 5000000),
  ADD CONSTRAINT profesionales_calificacion_check CHECK (calificacion BETWEEN 0 AND 5),
  ADD CONSTRAINT profesionales_num_calificaciones_check CHECK (num_calificaciones >= 0),
  ADD CONSTRAINT profesionales_dias_validos
    CHECK (dias_atencion <@ ARRAY['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom']::text[] AND cardinality(dias_atencion) <= 7),
  ADD CONSTRAINT profesionales_modalidades_validas
    CHECK (modalidades <@ ARRAY['visita', 'virtual']::text[] AND cardinality(modalidades) <= 2),
  ADD CONSTRAINT profesionales_enfoques_maximo CHECK (cardinality(enfoques) <= 6),
  ADD CONSTRAINT profesionales_verificado_en_coherente CHECK (verificado OR verificado_en IS NULL);

COMMENT ON COLUMN profesionales.especialidad        IS 'Texto libre histórico («Zootecnista · Nutrición animal»). La API no lo lee ni lo escribe: usa especialidad_codigo.';
COMMENT ON COLUMN profesionales.especialidad_codigo IS 'Especialidad del catálogo cerrado (zootecnia, veterinaria, agronomia, piscicultura, ingenieria_agricola, administracion_agropecuaria). NULL mientras la ficha está incompleta.';
COMMENT ON COLUMN profesionales.dias_atencion       IS 'Códigos de día (lun, mar, mie, jue, vie, sab, dom). La API los entrega siempre en ese orden.';
COMMENT ON COLUMN profesionales.modalidades         IS 'Modalidades de atención del perfil: visita (a la finca) y/o virtual.';
COMMENT ON COLUMN profesionales.calificacion        IS 'Promedio denormalizado, 0 con num_calificaciones = 0 («sin calificar»). Aún no hay mecanismo de calificación para profesionales.';
COMMENT ON COLUMN profesionales.verificado          IS 'El administrador verificó la ficha. Solo puede ser true si ficha_completa (trigger profesionales_invariantes).';
COMMENT ON COLUMN profesionales.verificado_en       IS 'Cuándo se verificó (NULL si no está verificada).';
COMMENT ON COLUMN profesionales.activo              IS 'Interruptor del administrador: false = desactivada, no aparece en el directorio aunque esté verificada.';
COMMENT ON COLUMN profesionales.ficha_completa      IS 'El profesional guardó la ficha con todos los datos mínimos al menos una vez (condición para poder verificarla).';

CREATE INDEX profesionales_municipio_idx ON profesionales (municipio_id);
-- Las fichas que salen en el directorio (el resto de condiciones, usuario activo y rol vigente, se comprueba en la consulta).
CREATE INDEX profesionales_publicados_idx ON profesionales (especialidad_codigo) WHERE activo AND verificado AND ficha_completa;

-- -----------------------------------------------------------------------------
-- 2. servicios: unidad, orden y precio obligatorio
-- -----------------------------------------------------------------------------

UPDATE servicios SET precio = 0 WHERE precio IS NULL;

ALTER TABLE servicios
  ADD COLUMN unidad text     NOT NULL DEFAULT 'consulta',
  ADD COLUMN orden  smallint NOT NULL DEFAULT 0,
  ALTER COLUMN precio SET DEFAULT 0,
  ALTER COLUMN precio SET NOT NULL,
  ADD CONSTRAINT servicios_unidad_check CHECK (unidad IN ('consulta', 'visita', 'hora', 'proyecto', 'mes')),
  ADD CONSTRAINT servicios_precio_maximo CHECK (precio <= 50000000);

COMMENT ON COLUMN servicios.unidad    IS 'Unidad de cobro: consulta, visita, hora, proyecto o mes.';
COMMENT ON COLUMN servicios.orden     IS 'Posición del servicio en la ficha (el orden en que el profesional los guardó).';
COMMENT ON COLUMN servicios.activo    IS 'false = el profesional lo quitó de su ficha (baja lógica: el id se conserva por si se reactiva o se referencia).';
COMMENT ON COLUMN servicios.modalidad IS 'Dato histórico de nivel servicio. La modalidad de atención vive en profesionales.modalidades; la API no expone esta columna.';

CREATE INDEX servicios_profesional_activos_idx ON servicios (profesional_id, orden) WHERE activo;

-- -----------------------------------------------------------------------------
-- 3. Municipios donde atiende visitas cada profesional (catálogo de municipios)
-- -----------------------------------------------------------------------------

CREATE TABLE profesional_municipios (
  profesional_id uuid        NOT NULL REFERENCES profesionales(id) ON DELETE CASCADE,
  municipio_id   uuid        NOT NULL REFERENCES municipios(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profesional_id, municipio_id)
);
CREATE INDEX profesional_municipios_municipio_idx ON profesional_municipios (municipio_id);

-- -----------------------------------------------------------------------------
-- 4. Eventos de contacto (teléfono, correo, WhatsApp): solo-inserción, alimenta contactosMes
-- -----------------------------------------------------------------------------

CREATE TABLE profesional_contactos (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  profesional_id uuid        NOT NULL REFERENCES profesionales(id) ON DELETE CASCADE,
  usuario_id     uuid        NOT NULL REFERENCES usuarios(id),
  canal          text        NOT NULL CHECK (canal IN ('telefono', 'correo', 'whatsapp')),
  created_at     timestamptz NOT NULL DEFAULT now()
);
-- Cuenta del último mes y deduplicación de la última hora.
CREATE INDEX profesional_contactos_profesional_idx ON profesional_contactos (profesional_id, created_at DESC);

COMMENT ON TABLE profesional_contactos IS 'Un evento por contacto con un profesional. No guarda IP ni mensaje. Lo ve el dueño solo como contadores (contactosMes).';

-- -----------------------------------------------------------------------------
-- 5. Relleno de las filas que ya existen (ver el bloque; el mismo texto está en la 0101)
-- -----------------------------------------------------------------------------

-- >>> RELLENO_DE_FICHAS_HEREDADAS (este bloque es IDÉNTICO en 0003 y en 0101; migrador.spec.ts lo compara)
-- Una «ficha heredada» es una fila de `profesionales` que viene de antes de la Entrega 2A (la sembró la migración 0100):
-- tiene el texto libre histórico en `especialidad` y todos los campos nuevos en su valor por defecto. Las fichas creadas
-- por la API (campo `especialidad` vacío) NO se tocan, así que el bloque es idempotente y seguro de repetir.
CREATE TEMP TABLE _fichas_heredadas ON COMMIT DROP AS
SELECT p.id,
       -- «Zootecnista · Nutrición animal» → título «Zootecnista» y enfoque «Nutrición animal»
       left(btrim(split_part(p.especialidad, ' · ', 1)), 60) AS titulo,
       CASE WHEN strpos(p.especialidad, ' · ') > 0
            THEN ARRAY[left(btrim(substr(p.especialidad, strpos(p.especialidad, ' · ') + 3)), 40)]
            ELSE ARRAY[]::text[] END AS enfoques,
       -- Misma tabla de prioridad que `aCodigoEspecialidad` (domain/vocabularios.ts)
       CASE WHEN unaccent(lower(p.especialidad)) LIKE '%veterinari%' THEN 'veterinaria'
            WHEN unaccent(lower(p.especialidad)) LIKE '%zootecn%' THEN 'zootecnia'
            WHEN unaccent(lower(p.especialidad)) LIKE '%agronom%' THEN 'agronomia'
            WHEN unaccent(lower(p.especialidad)) LIKE '%acuicult%'
              OR unaccent(lower(p.especialidad)) LIKE '%piscicult%' THEN 'piscicultura'
            WHEN unaccent(lower(p.especialidad)) LIKE '%agricola%' THEN 'ingenieria_agricola'
            WHEN unaccent(lower(p.especialidad)) LIKE '%administra%' THEN 'administracion_agropecuaria'
       END AS especialidad_codigo,
       btrim(u.telefono) AS telefono,
       -- presencial → visita, virtual → virtual; sin servicios, ambas
       COALESCE(
         NULLIF(ARRAY(SELECT v.codigo
                        FROM (VALUES (1, 'visita', 'presencial'), (2, 'virtual', 'virtual')) AS v(orden, codigo, modalidad)
                       WHERE EXISTS (SELECT 1 FROM servicios s WHERE s.profesional_id = p.id AND s.modalidad = v.modalidad)
                       ORDER BY v.orden), ARRAY[]::text[]),
         ARRAY['visita', 'virtual']) AS modalidades
  FROM profesionales p
  JOIN usuarios u ON u.id = p.usuario_id
 WHERE NOT p.ficha_completa AND p.titulo = '' AND p.especialidad_codigo IS NULL AND btrim(p.especialidad) <> '';

-- Servicios de las fichas heredadas: unidad según el nombre y orden estable (por fecha de creación y nombre)
UPDATE servicios s
   SET unidad = CASE WHEN unaccent(lower(s.nombre)) LIKE '%visita%' THEN 'visita'
                     WHEN unaccent(lower(s.nombre)) ~ '(plan|diagnostico|formulacion|diseno)' THEN 'proyecto'
                     ELSE 'consulta' END,
       orden = r.n
  FROM (SELECT s2.id,
               (row_number() OVER (PARTITION BY s2.profesional_id ORDER BY s2.created_at, s2.nombre, s2.id) - 1)::smallint AS n
          FROM servicios s2
         WHERE s2.profesional_id IN (SELECT id FROM _fichas_heredadas)) r
 WHERE s.id = r.id;

-- Municipio de atención: el municipio base, para quien atiende visitas (misma regla que el PUT de la ficha)
INSERT INTO profesional_municipios (profesional_id, municipio_id)
SELECT p.id, p.municipio_id
  FROM profesionales p
  JOIN _fichas_heredadas h ON h.id = p.id
 WHERE 'visita' = ANY (h.modalidades)
ON CONFLICT DO NOTHING;

-- La ficha: una sola sentencia deja campos, completitud y verificación coherentes entre sí.
-- Completa = título, especialidad, teléfono y descripción presentes (la disponibilidad por defecto ya cumple lo demás).
-- Una ficha verificada que no queda completa pierde la verificación (no puede salir en el directorio sin datos).
UPDATE profesionales p
   SET titulo = h.titulo,
       especialidad_codigo = h.especialidad_codigo,
       enfoques = h.enfoques,
       telefono = h.telefono,
       dias_atencion = ARRAY['lun', 'mar', 'mie', 'jue', 'vie'],
       modalidades = h.modalidades,
       ficha_completa = (h.titulo <> '' AND h.especialidad_codigo IS NOT NULL AND h.telefono <> '' AND btrim(p.descripcion) <> ''),
       verificado = p.verificado
                    AND (h.titulo <> '' AND h.especialidad_codigo IS NOT NULL AND h.telefono <> '' AND btrim(p.descripcion) <> ''),
       verificado_en = CASE WHEN p.verificado
                             AND (h.titulo <> '' AND h.especialidad_codigo IS NOT NULL AND h.telefono <> '' AND btrim(p.descripcion) <> '')
                            THEN p.updated_at END
  FROM _fichas_heredadas h
 WHERE h.id = p.id;
-- <<< RELLENO_DE_FICHAS_HEREDADAS

-- -----------------------------------------------------------------------------
-- 6. Invariantes de la ficha (después del relleno, para no chocar con filas heredadas)
--    I1: verificado ⇒ ficha_completa.   I2: ficha_completa ⇒ datos mínimos.
--    Solo BEFORE UPDATE: la API únicamente inserta fichas vacías y todo lo demás es UPDATE. Un INSERT directo con
--    verificado = true (la 0100) no se revisa a propósito: ver el encabezado.
-- -----------------------------------------------------------------------------

CREATE FUNCTION profesionales_invariantes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ficha_completa AND NOT (
       btrim(NEW.titulo) <> '' AND NEW.especialidad_codigo IS NOT NULL AND btrim(NEW.telefono) <> ''
       AND btrim(NEW.descripcion) <> '' AND cardinality(NEW.dias_atencion) >= 1
       AND cardinality(NEW.modalidades) >= 1 AND NEW.hora_fin > NEW.hora_inicio) THEN
    RAISE EXCEPTION 'La ficha del profesional % no tiene los datos mínimos para estar completa', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'profesionales_ficha_completa_coherente';
  END IF;
  IF NEW.verificado AND NOT NEW.ficha_completa THEN
    RAISE EXCEPTION 'La ficha del profesional % no está completa y no puede estar verificada', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'profesionales_verificado_exige_ficha';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profesionales_invariantes
  BEFORE UPDATE ON profesionales
  FOR EACH ROW EXECUTE FUNCTION profesionales_invariantes();
