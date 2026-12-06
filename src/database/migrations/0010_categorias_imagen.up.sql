-- =============================================================================
-- Zu Agro · Migración 0010 · Foto de las categorías del marketplace
-- =============================================================================
-- La portada muestra las 7 categorías como tarjetas con foto. La foto sale de una de dos fuentes, en este orden:
--
--   * `categoria_imagenes`: la foto que el ADMINISTRADOR sube desde su panel (JPEG, PNG o WebP de hasta 2 MB). Se guarda en la
--     base y no en disco porque el contenedor de Easypanel se recrea en cada despliegue y perdería los archivos. Como mucho una
--     fila por categoría (la llave primaria es la categoría): reemplazar la foto actualiza esa fila.
--   * `categorias.imagen`: enlace (URL http/https) a una foto externa, como las demás fotos del sistema (ver la 0006). Lo usa la
--     demostración (0110) y queda de respaldo mientras no haya foto subida.
--
-- `version` rompe la caché: la API publica la foto en `/api/v1/categorias/{slug}/imagen?v={version}` con caché de un año
-- (immutable), así que la URL tiene que cambiar cada vez que cambia la foto. Sale de una SECUENCIA (y no de un contador por
-- fila) para que una categoría nunca repita versión aunque se quite la foto y se suba otra: con un contador, la fila nueva
-- volvería a la versión 1 y el navegador seguiría mostrando la foto vieja que tiene en caché con esa misma URL.
--
-- Reglas de esta migración
--   * Aditiva: columna NULL sin default y tabla nueva; no toca datos existentes. Corre antes que la 0100 congelada (que no
--     sabe nada de fotos de categorías: sus categorías quedan sin foto) y la 0110 pone los enlaces de demostración.
--   * El tipo y el peso los valida el servicio, por los BYTES del archivo (no por lo que declara el cliente); la base impone los
--     mismos límites con CHECK. El enlace (http/https, <= 500) sigue la misma regla que `profesionales.foto` (0006).
--   * `datos` se guarda fuera de línea y sin comprimir (STORAGE EXTERNAL): JPEG, PNG y WebP ya vienen comprimidos, y así las
--     consultas que solo leen `version` (el listado público de categorías) no cargan los bytes.
--   * La 0100.down vacía también `categoria_imagenes` (su TRUNCATE debe incluir toda tabla con FK a las de su lista).
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

ALTER TABLE categorias ADD COLUMN imagen text;
ALTER TABLE categorias
  ADD CONSTRAINT categorias_imagen_check
  CHECK (imagen IS NULL OR (imagen ~ '^https?://' AND char_length(imagen) <= 500));

COMMENT ON COLUMN categorias.imagen IS
  'Enlace (http/https) a una foto externa de la categoría. Respaldo: si hay foto subida (categoria_imagenes) se muestra esa.';

-- Versión de las fotos subidas: crece siempre y nunca se repite (ver el encabezado).
CREATE SEQUENCE categoria_imagenes_version_seq AS integer;

CREATE TABLE categoria_imagenes (
  categoria_id    uuid PRIMARY KEY REFERENCES categorias (id) ON DELETE CASCADE,
  -- Tipo detectado por los bytes del archivo (no el que declaró el navegador).
  tipo            text NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
  -- Hasta 2 MB (2 * 1024 * 1024 bytes).
  datos           bytea NOT NULL CHECK (octet_length(datos) BETWEEN 1 AND 2097152),
  version         integer NOT NULL DEFAULT nextval('categoria_imagenes_version_seq') CHECK (version >= 1),
  -- Administrador que subió la foto (NULL si después se borró su usuario).
  actualizado_por uuid REFERENCES usuarios (id) ON DELETE SET NULL,
  actualizado_en  timestamptz NOT NULL DEFAULT now()
);
ALTER SEQUENCE categoria_imagenes_version_seq OWNED BY categoria_imagenes.version;
ALTER TABLE categoria_imagenes ALTER COLUMN datos SET STORAGE EXTERNAL;

COMMENT ON TABLE categoria_imagenes IS
  'Foto de cada categoría subida por el administrador (una por categoría). Tiene prioridad sobre el enlace categorias.imagen.';
COMMENT ON COLUMN categoria_imagenes.version IS
  'Cambia en cada subida (secuencia, nunca se repite): va en la URL pública (?v=) y en el ETag para romper la caché.';
