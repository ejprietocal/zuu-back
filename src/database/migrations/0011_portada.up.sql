-- =============================================================================
-- Zu Agro · Migración 0011 · Carrusel de la portada del marketplace
-- =============================================================================
-- La portada abre con un CARRUSEL de diapositivas que el ADMINISTRADOR personaliza desde su panel: cada diapositiva tiene
-- foto de fondo, título (en dos líneas: `titulo` y, opcional, `titulo_destacado`, que el front pinta resaltada), descripción
-- y, opcional, un botón con enlace. El administrador decide además cada cuántos segundos avanza y si avanza solo.
--
--   * `portada_config`: UNA sola fila (id = 1, con CHECK): `intervalo_segundos` (3 a 30) y `autoplay`.
--   * `portada_slides`: las diapositivas, en `orden` 1..n sin huecos (lo mantiene el servicio) y como mucho 10 (CHECK del
--     rango 1..10 + UNIQUE). El UNIQUE de `orden` es DEFERRABLE: reordenar o compactar se hace en UNA sentencia UPDATE y
--     la unicidad se comprueba al final de la sentencia (no fila por fila). `activo = false` la oculta del público.
--     `imagen` es un ENLACE (http/https) a una foto externa, como `categorias.imagen` (0010): lo usa la demostración (0111).
--   * `portada_slide_imagenes`: la foto que el administrador SUBE (JPEG, PNG o WebP de hasta 2 MB), guardada en la base y no
--     en disco porque el contenedor se recrea en cada despliegue. Una por diapositiva (la llave primaria es la diapositiva);
--     tiene prioridad sobre el enlace. Igual que `categoria_imagenes` (0010).
--
-- `version` rompe la caché: la API publica la foto en `/api/v1/portada/slides/{id}/imagen?v={version}` con caché de un año
-- (immutable). Sale de una SECUENCIA para que nunca se repita, aunque se quite la foto y se suba otra.
--
-- Datos ESTRUCTURALES (también sin datos de demostración): la fila de configuración (6 segundos, avance automático) y UNA
-- diapositiva inicial con el texto que tenía la portada, sin botón ni foto, para que el administrador la encuentre y la
-- edite. Su id es fijo (UUID v5 de «portada:slide:inicial», ver datos-demo/ids.ts): la 0111 le pone la foto de demostración.
--
-- Reglas de esta migración
--   * Aditiva: solo tablas nuevas; no toca datos existentes. Corre antes que la 0100 congelada (que no sabe nada de la portada).
--   * Los límites de texto son los de la validación del servicio (`portada/domain/slide.ts`); la base los impone con CHECK.
--     El enlace del botón es una ruta interna (`/buscar?q=huevo`: empieza por `/`, sin `//` ni `\` al inicio, sin espacios)
--     o una dirección http/https.
--   * La 0100.down vacía `portada_slide_imagenes` (tiene FK a `usuarios`, que su TRUNCATE vacía). La configuración y las
--     diapositivas no son datos de negocio: se conservan.
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Configuración (una sola fila)
-- -----------------------------------------------------------------------------

CREATE TABLE portada_config (
  id                 smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  -- Cada cuántos segundos pasa a la siguiente diapositiva.
  intervalo_segundos smallint    NOT NULL DEFAULT 6 CHECK (intervalo_segundos BETWEEN 3 AND 30),
  -- true: avanza solo; false: solo con las flechas o los puntos.
  autoplay           boolean     NOT NULL DEFAULT true,
  actualizado_en     timestamptz NOT NULL DEFAULT now()
);
INSERT INTO portada_config (id) VALUES (1);

COMMENT ON TABLE portada_config IS
  'Configuración del carrusel de la portada (una sola fila, id = 1): intervalo en segundos y avance automático.';

-- -----------------------------------------------------------------------------
-- 2. Diapositivas
-- -----------------------------------------------------------------------------

CREATE TABLE portada_slides (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Posición (1 = la primera). 1..n sin huecos; como mucho 10 diapositivas.
  orden            smallint    NOT NULL CHECK (orden BETWEEN 1 AND 10),
  -- Primera línea del título. Recortado, de 1 a 80 caracteres.
  titulo           text        NOT NULL CHECK (titulo = btrim(titulo) AND char_length(titulo) BETWEEN 1 AND 80),
  -- Segunda línea del título, resaltada (opcional). NULL = sin segunda línea.
  titulo_destacado text        CHECK (titulo_destacado IS NULL
                                      OR (titulo_destacado = btrim(titulo_destacado)
                                          AND char_length(titulo_destacado) BETWEEN 1 AND 60)),
  descripcion      text        NOT NULL DEFAULT '' CHECK (descripcion = btrim(descripcion) AND char_length(descripcion) <= 240),
  -- Botón opcional: texto y enlace van juntos (los dos o ninguno).
  texto_boton      text        CHECK (texto_boton IS NULL
                                      OR (texto_boton = btrim(texto_boton) AND char_length(texto_boton) BETWEEN 1 AND 30)),
  enlace_boton     text        CHECK (enlace_boton IS NULL
                                      OR (char_length(enlace_boton) BETWEEN 1 AND 300
                                          AND enlace_boton !~ '[[:space:][:cntrl:]]'
                                          AND (enlace_boton ~ '^/([^/\\][^\\]*)?$' OR enlace_boton ~ '^https?://'))),
  -- Enlace (http/https) a una foto externa. Respaldo: si hay foto subida (portada_slide_imagenes) se muestra esa.
  imagen           text        CHECK (imagen IS NULL OR (imagen ~ '^https?://' AND char_length(imagen) <= 500)),
  activo           boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT portada_slides_boton_check CHECK ((texto_boton IS NULL) = (enlace_boton IS NULL)),
  -- DEFERRABLE (inmediato por defecto): se comprueba al final de cada sentencia, así un UPDATE puede permutar posiciones.
  CONSTRAINT portada_slides_orden_key UNIQUE (orden) DEFERRABLE INITIALLY IMMEDIATE
);

-- El bloque DO de la 0001 solo recorrió las tablas que existían entonces: esta crea su propio trigger.
CREATE TRIGGER portada_slides_set_updated_at BEFORE UPDATE ON portada_slides
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE portada_slides IS
  'Diapositivas del carrusel de la portada, en orden 1..n (máximo 10). Las inactivas no salen al público.';
COMMENT ON COLUMN portada_slides.titulo_destacado IS
  'Segunda línea del título que el front pinta resaltada (verde claro). NULL = sin segunda línea.';
COMMENT ON COLUMN portada_slides.enlace_boton IS
  'Ruta interna del front (empieza por /) o dirección http/https. Va siempre junto con texto_boton.';
COMMENT ON COLUMN portada_slides.imagen IS
  'Enlace (http/https) a una foto externa. Respaldo: si hay foto subida (portada_slide_imagenes) se muestra esa.';

-- -----------------------------------------------------------------------------
-- 3. Fotos subidas por el administrador
-- -----------------------------------------------------------------------------

-- Versión de las fotos subidas: crece siempre y nunca se repite (ver el encabezado).
CREATE SEQUENCE portada_slide_imagenes_version_seq AS integer;

CREATE TABLE portada_slide_imagenes (
  slide_id        uuid        PRIMARY KEY REFERENCES portada_slides (id) ON DELETE CASCADE,
  -- Tipo detectado por los bytes del archivo (no el que declaró el navegador).
  tipo            text        NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
  -- Hasta 2 MB (2 * 1024 * 1024 bytes).
  datos           bytea       NOT NULL CHECK (octet_length(datos) BETWEEN 1 AND 2097152),
  version         integer     NOT NULL DEFAULT nextval('portada_slide_imagenes_version_seq') CHECK (version >= 1),
  -- Administrador que subió la foto (NULL si después se borró su usuario).
  actualizado_por uuid        REFERENCES usuarios (id) ON DELETE SET NULL,
  actualizado_en  timestamptz NOT NULL DEFAULT now()
);
ALTER SEQUENCE portada_slide_imagenes_version_seq OWNED BY portada_slide_imagenes.version;
-- Fuera de línea y sin comprimir: JPEG, PNG y WebP ya vienen comprimidos, y las consultas que solo leen `version` (la
-- portada pública) no cargan los bytes.
ALTER TABLE portada_slide_imagenes ALTER COLUMN datos SET STORAGE EXTERNAL;

COMMENT ON TABLE portada_slide_imagenes IS
  'Foto de fondo de cada diapositiva subida por el administrador (una por diapositiva). Tiene prioridad sobre portada_slides.imagen.';
COMMENT ON COLUMN portada_slide_imagenes.version IS
  'Cambia en cada subida (secuencia, nunca se repite): va en la URL pública (?v=) y en el ETag para romper la caché.';

-- -----------------------------------------------------------------------------
-- 4. Diapositiva inicial (estructural)
-- -----------------------------------------------------------------------------

INSERT INTO portada_slides (id, orden, titulo, titulo_destacado, descripcion)
VALUES (
  '749c664f-c88b-5de2-933c-218e844faebe',
  1,
  'Todo para tu finca,',
  'en un solo lugar',
  'Insumos, asistencia técnica, experiencias y transporte del campo colombiano. Compara por costo total: precio más envío hasta tu finca.'
);
