-- =============================================================================
-- Zu Agro · Migración 0107 · La marca pasa de «Zu-Agroo» a «Zu Agro» en los textos guardados
-- =============================================================================
-- El código ya dice «Zu Agro», pero varios textos viven en la base y los escribieron migraciones congeladas (0001, 0004,
-- 0103) o los datos de demostración (0102, 0104), que no se editan. Esta migración los corrige donde están:
--
--   * Datos: reemplaza «Zu-Agroo» por «Zu Agro» en las columnas de texto que muestra la plataforma o que escribe su equipo:
--       roles.descripcion (el rol admin: «Equipo de Zu-Agroo: …»), permisos.descripcion, categorias.descripcion,
--       membresia_planes.nombre y .descripcion (el plan Esencial de la demostración), membresias.motivo y .nota_admin,
--       aliados.descripcion y .motivo_suspension, establecimientos.resumen, .descripcion, .condiciones y .motivo_suspension
--       (el establecimiento suspendido de la demostración) y experiencias.resumen y .descripcion.
--   * Comentarios del esquema (COMMENT ON) que mencionan la marca (los de `establecimientos` de la 0004).
--
-- Reglas de esta migración
--   * Solo cambia las filas que contienen «Zu-Agroo»: en tablas vacías (base nueva sin demostración) no hace nada y repetirla
--     no cambia nada. En las filas tocadas, el trigger set_updated_at() renueva updated_at.
--   * No toca correos ni identificadores (los dominios `…demo.zuagroo.test` no llevan guion ni mayúsculas), ni nombres
--     propios que escribió cada usuario (nombre de la tienda o del establecimiento), ni `pedido_eventos` (solo-inserción).
--   * Robusta con el esquema: cada columna se actualiza solo si existe (las pruebas aplican subconjuntos de migraciones).
--   * Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

DO $$
DECLARE
  objetivo record;
  comentario record;
BEGIN
  -- 1. Datos.
  FOR objetivo IN
    SELECT c.table_name AS tabla, c.column_name AS columna
      FROM (VALUES
        ('roles',            'descripcion'),
        ('permisos',         'descripcion'),
        ('categorias',       'descripcion'),
        ('membresia_planes', 'nombre'),
        ('membresia_planes', 'descripcion'),
        ('membresias',       'motivo'),
        ('membresias',       'nota_admin'),
        ('aliados',          'descripcion'),
        ('aliados',          'motivo_suspension'),
        ('establecimientos', 'resumen'),
        ('establecimientos', 'descripcion'),
        ('establecimientos', 'condiciones'),
        ('establecimientos', 'motivo_suspension'),
        ('experiencias',     'resumen'),
        ('experiencias',     'descripcion')
      ) AS v(tabla, columna)
      JOIN information_schema.columns c
        ON c.table_schema = current_schema() AND c.table_name = v.tabla AND c.column_name = v.columna
     WHERE c.data_type = 'text'
     ORDER BY 1, 2
  LOOP
    EXECUTE format(
      'UPDATE %I SET %I = replace(%I, %L, %L) WHERE strpos(%I, %L) > 0',
      objetivo.tabla, objetivo.columna, objetivo.columna, 'Zu-Agroo', 'Zu Agro', objetivo.columna, 'Zu-Agroo'
    );
  END LOOP;

  -- 2. Comentarios de tablas y columnas del esquema.
  FOR comentario IN
    SELECT c.oid::regclass AS tabla, a.attname AS columna, d.description AS texto
      FROM pg_description d
      JOIN pg_class c ON c.oid = d.objoid AND d.classoid = 'pg_class'::regclass AND c.relkind IN ('r', 'p')
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = current_schema()
      LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = d.objsubid AND d.objsubid > 0
     WHERE strpos(d.description, 'Zu-Agroo') > 0
  LOOP
    IF comentario.columna IS NULL THEN
      EXECUTE format('COMMENT ON TABLE %s IS %L', comentario.tabla, replace(comentario.texto, 'Zu-Agroo', 'Zu Agro'));
    ELSE
      EXECUTE format('COMMENT ON COLUMN %s.%I IS %L', comentario.tabla, comentario.columna,
                     replace(comentario.texto, 'Zu-Agroo', 'Zu Agro'));
    END IF;
  END LOOP;
END
$$;
