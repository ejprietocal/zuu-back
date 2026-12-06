-- =============================================================================
-- Zu Agro · Reversión de la migración 0111 · Carrusel de la portada (demostración)
-- =============================================================================
-- Deshace SOLO lo que puso la 0111 y que el administrador no cambió después:
--   * borra las tres diapositivas de demostración (por id) cuyos textos, botón y foto siguen siendo los de la 0111 y que no
--     tienen foto subida; una que el administrador editó se queda;
--   * deja sin foto la diapositiva inicial solo si su enlace sigue siendo exactamente el que puso la 0111;
--   * vuelve a numerar `orden` 1..n sin huecos (una sola sentencia: el UNIQUE de `orden` es DEFERRABLE).
-- La configuración del carrusel no se toca. Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

DELETE FROM portada_slides s
 USING (VALUES
  ('7d0bc654-ee55-5564-9dd7-864d0549a881', 'Impulsa tu producción', 'con lo mejor del campo',
      'Encuentra insumos, maquinaria y aliados para hacer crecer tu finca.',
      'Explorar productos', '/buscar',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/Smiling_in_a_cornfield_%28Unsplash%29.jpg/500px-Smiling_in_a_cornfield_%28Unsplash%29.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  ('408ce0b4-745b-5213-b7d5-48a2801a282c', 'Asistencia técnica', 'para tu finca',
      'Veterinarios, agrónomos y zootecnistas de tu región, con su tarifa y su cobertura.',
      'Ver profesionales', '/profesionales',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/Idyllic_rural_landscape_with_pasture_and_cows_%2854888547106%29.jpg/960px-Idyllic_rural_landscape_with_pasture_and_cows_%2854888547106%29.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail'),
  ('14e5a71b-67c6-5d82-b965-5111f9d5130a', 'Transporte para tu carga', 'del campo a tu destino',
      'Fletes de ganado, cosecha y maquinaria con transportadores que cubren tu municipio.',
      'Pedir un flete', '/transporte',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Silage_windrows_and_two_tractors_2.jpg/960px-Silage_windrows_and_two_tractors_2.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail')
  ) AS v(id, titulo, titulo_destacado, descripcion, texto_boton, enlace_boton, imagen)
 WHERE s.id = v.id::uuid
   AND s.titulo = v.titulo
   AND s.titulo_destacado IS NOT DISTINCT FROM v.titulo_destacado
   AND s.descripcion = v.descripcion
   AND s.texto_boton IS NOT DISTINCT FROM v.texto_boton
   AND s.enlace_boton IS NOT DISTINCT FROM v.enlace_boton
   AND s.imagen IS NOT DISTINCT FROM v.imagen
   AND NOT EXISTS (SELECT 1 FROM portada_slide_imagenes i WHERE i.slide_id = s.id);

UPDATE portada_slides
   SET imagen = NULL
 WHERE id = '749c664f-c88b-5de2-933c-218e844faebe'
   AND imagen = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/89/Coffee_farm_in_Colombia_%284604545436%29.jpg/960px-Coffee_farm_in_Colombia_%284604545436%29.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail';

UPDATE portada_slides s
   SET orden = n.nuevo
  FROM (SELECT id, row_number() OVER (ORDER BY orden, id) AS nuevo FROM portada_slides) AS n
 WHERE s.id = n.id
   AND s.orden <> n.nuevo;
