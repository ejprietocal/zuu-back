-- =============================================================================
-- Zu Agro · Migración 0111 · Carrusel de la portada (demostración)
-- =============================================================================
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\./) la omite con
-- INCLUIR_DATOS_DEMO=false. Corre DESPUÉS de la 0011 (tablas del carrusel y diapositiva inicial).
--
-- Deja la portada de la demostración con 4 diapositivas con foto (ENLACES a fotos libres de Wikimedia Commons que ya están
-- en src/database/seeds/data/fotos-demo.json, clave `fuentes`; créditos en docs/creditos-fotos.md). No se descarga ni se
-- guarda ningún archivo. Los id son fijos (UUID v5 de «portada:slide:<nombre>», ver datos-demo/ids.ts): el mock del front
-- usa los mismos.
--
--   1. La diapositiva inicial de la 0011 (749c664f-…): solo le pone la foto «Coffee farm in Colombia» (fuente f62e301cfee).
--   2. «Impulsa tu producción / con lo mejor del campo» → «Explorar productos» (/buscar), foto f59d1261240.
--   3. «Asistencia técnica / para tu finca» → «Ver profesionales» (/profesionales), foto fc1c04dd9a5.
--   4. «Transporte para tu carga / del campo a tu destino» → «Pedir un flete» (/transporte), foto f1f622478ac.
--
-- Idempotente y sin pisar nada: la foto de la inicial solo se pone si sigue sin foto (ni enlace ni foto subida); las otras
-- tres se agregan al final solo si no existen ya y sin pasar de 10 diapositivas. Volver a correrla no cambia nada.
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

UPDATE portada_slides s
   SET imagen = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/89/Coffee_farm_in_Colombia_%284604545436%29.jpg/960px-Coffee_farm_in_Colombia_%284604545436%29.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'
 WHERE s.id = '749c664f-c88b-5de2-933c-218e844faebe'
   AND s.imagen IS NULL
   AND NOT EXISTS (SELECT 1 FROM portada_slide_imagenes i WHERE i.slide_id = s.id);

INSERT INTO portada_slides (id, orden, titulo, titulo_destacado, descripcion, texto_boton, enlace_boton, imagen)
SELECT v.id::uuid,
       (SELECT COALESCE(max(orden), 0) FROM portada_slides) + row_number() OVER (ORDER BY v.n),
       v.titulo, v.titulo_destacado, v.descripcion, v.texto_boton, v.enlace_boton, v.imagen
  FROM (VALUES
  (1, '7d0bc654-ee55-5564-9dd7-864d0549a881', 'Impulsa tu producción', 'con lo mejor del campo',
      'Encuentra insumos, maquinaria y aliados para hacer crecer tu finca.',
      'Explorar productos', '/buscar',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/Smiling_in_a_cornfield_%28Unsplash%29.jpg/500px-Smiling_in_a_cornfield_%28Unsplash%29.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  (2, '408ce0b4-745b-5213-b7d5-48a2801a282c', 'Asistencia técnica', 'para tu finca',
      'Veterinarios, agrónomos y zootecnistas de tu región, con su tarifa y su cobertura.',
      'Ver profesionales', '/profesionales',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/Idyllic_rural_landscape_with_pasture_and_cows_%2854888547106%29.jpg/960px-Idyllic_rural_landscape_with_pasture_and_cows_%2854888547106%29.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  (3, '14e5a71b-67c6-5d82-b965-5111f9d5130a', 'Transporte para tu carga', 'del campo a tu destino',
      'Fletes de ganado, cosecha y maquinaria con transportadores que cubren tu municipio.',
      'Pedir un flete', '/transporte',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Silage_windrows_and_two_tractors_2.jpg/960px-Silage_windrows_and_two_tractors_2.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail')
  ) AS v(n, id, titulo, titulo_destacado, descripcion, texto_boton, enlace_boton, imagen)
 WHERE NOT EXISTS (SELECT 1 FROM portada_slides s WHERE s.id = v.id::uuid)
 ORDER BY v.n
 LIMIT GREATEST(0, 10 - (SELECT count(*) FROM portada_slides));
