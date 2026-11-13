-- =============================================================================
-- Zu-Agroo · Migración 0101 · Datos de demostración de profesionales (Entrega 2A)
-- =============================================================================
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\./) la omite con
-- INCLUIR_DATOS_DEMO=false, igual que la 0100, y las bases desechables de las pruebas e2e nunca la ven.
--
-- Por qué existe: la 0003 (esquema) corre ANTES que la 0100 en una base nueva. Las 8 profesionales y 16 servicios que
-- inserta la 0100 (CONGELADA, no se regenera) llegan entonces con los campos nuevos en su valor por defecto: sin título,
-- sin especialidad_codigo, sin teléfono, sin disponibilidad, `ficha_completa = false`. Esta migración corre después de la
-- 0100 y las completa con EL MISMO relleno que la 0003 aplica a las bases ya desplegadas (el bloque entre los marcadores
-- es idéntico; migrador.spec.ts lo comprueba). Resultado en ambos caminos: 5 fichas publicadas (las verificadas de la
-- 0100) y 3 «en revisión», todas con servicios, unidad, orden y municipio de atención.
--
-- Es idempotente: solo toca fichas «heredadas» (texto histórico en `especialidad` y campos nuevos sin llenar).
-- No inventa calificaciones ni contactos: calificacion = 0 y num_calificaciones = 0 («sin calificar»).
-- =============================================================================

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
