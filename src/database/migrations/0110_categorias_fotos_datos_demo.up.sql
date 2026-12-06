-- =============================================================================
-- Zu Agro · Migración 0110 · Fotos de portada de las categorías (demostración, por enlace)
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-fotos» (src/database/seeds/fotos-sql.ts) a partir de la
-- clave «categorias» de src/database/seeds/data/fotos-demo.json (las mismas fotos de respaldo por categoría de la 0106). Mismo
-- JSON = mismo archivo, byte a byte. Los créditos de cada foto están en docs/creditos-fotos.md.
--
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\./) la omite con
-- INCLUIR_DATOS_DEMO=false. Corre DESPUÉS de la 0010 (columna `categorias.imagen`); las categorías ya existen (0009).
--
-- Contenido: 7 categorías con un ENLACE a una foto libre de Wikimedia Commons en `categorias.imagen`. No se
-- descarga ni se guarda ningún archivo y no pisa nada: solo toca categorías sin enlace. Una foto que suba el administrador
-- (`categoria_imagenes`) tiene prioridad sobre el enlace, así que tampoco la tapa.
-- =============================================================================

UPDATE categorias c
   SET imagen = v.url
  FROM (VALUES
  ('agricultura', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Field_of_crops_near_Bentley_Farm%2C_Holt_Heath_-_geograph.org.uk_-_8005978.jpg/960px-Field_of_crops_near_Bentley_Farm%2C_Holt_Heath_-_geograph.org.uk_-_8005978.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  ('agroindustria', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ea/The_processing_plant_at_Lakota_Foods_%2815690553980%29.jpg/960px-The_processing_plant_at_Lakota_Foods_%2815690553980%29.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  ('avicultura', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/26/Nick%27s_Organic_Farm_%2820130712-AMS-LSC-0668%29.jpg/960px-Nick%27s_Organic_Farm_%2820130712-AMS-LSC-0668%29.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  ('ganaderia', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Cows_lazing_around_in_Matukituki_Valley.jpg/960px-Cows_lazing_around_in_Matukituki_Valley.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  ('maquinaria', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Silage_windrows_and_two_tractors_2.jpg/960px-Silage_windrows_and_two_tractors_2.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  ('piscicultura', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3c/Fish_ponds_at_Yuantai_Fish_Fry_Breeding_Farm%2C_view_looking_northeast_from_roadside%2C_as_taken_on_21_February_2021.jpg/960px-Fish_ponds_at_Yuantai_Fish_Fry_Breeding_Farm%2C_view_looking_northeast_from_roadside%2C_as_taken_on_21_February_2021.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  ('porcicultura', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d4/Farm_Pigs_Feeding.jpg/960px-Farm_Pigs_Feeding.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail')
  ) AS v(slug, url)
 WHERE c.slug = v.slug
   AND c.imagen IS NULL;
