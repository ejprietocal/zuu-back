-- =============================================================================
-- Zu Agro · Reversión de la migración 0107 · Vuelve a «Zu-Agroo» en los textos guardados
-- =============================================================================
-- En las mismas columnas de la 0107 cambia «Zu Agro» (como palabra completa: no toca «Zu Agroindustria») por «Zu-Agroo», y
-- devuelve a su texto original los dos comentarios de `establecimientos` que escribió la 0004. Así la reversión encadenada
-- sigue funcionando: la 0103.down, por ejemplo, solo restaura la descripción del rol admin si encuentra el texto con
-- «Zu-Agroo».
--
-- Ojo: no distingue entre lo que cambió la 0107 y lo que se escribió después con la marca nueva; en esas columnas, todo
-- «Zu Agro» vuelve a «Zu-Agroo». Es una herramienta de desarrollo: en producción no se revierte.
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

DO $$
DECLARE
  objetivo record;
BEGIN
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
      'UPDATE %I SET %I = regexp_replace(%I, %L, %L, %L) WHERE %I ~ %L',
      objetivo.tabla, objetivo.columna, objetivo.columna, 'Zu Agro\M', 'Zu-Agroo', 'g', objetivo.columna, 'Zu Agro\M'
    );
  END LOOP;

  IF to_regclass('establecimientos') IS NOT NULL THEN
    IF obj_description('establecimientos'::regclass, 'pg_class') =
       'Establecimiento rural de Zu Agro Experiencias. Visible al público solo si estado = publicado (y completo: invariante I1 del servicio).' THEN
      COMMENT ON TABLE establecimientos IS
        'Establecimiento rural de Zu-Agroo Experiencias. Visible al público solo si estado = publicado (y completo: invariante I1 del servicio).';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = 'establecimientos' AND column_name = 'verificado')
       AND col_description('establecimientos'::regclass,
                           (SELECT attnum FROM pg_attribute WHERE attrelid = 'establecimientos'::regclass AND attname = 'verificado')) =
           'Información validada por Zu Agro. NO equivale a una certificación oficial.' THEN
      COMMENT ON COLUMN establecimientos.verificado IS 'Información validada por Zu-Agroo. NO equivale a una certificación oficial.';
    END IF;
  END IF;
END
$$;
