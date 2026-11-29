-- =============================================================================
-- Zu Agro · Reversión de la migración 0108 · Secciones de demostración del catálogo
-- =============================================================================
-- ARCHIVO GENERADO («npm run db:sql-catalogo»). Borra SOLO las secciones de demostración, por id (md5 del slug y el
-- nombre); sus productos quedan sin sección por la FK (ON DELETE SET NULL). Las secciones que hayan creado las tiendas no se
-- tocan.
-- =============================================================================

DELETE FROM catalogo_secciones s
 USING (VALUES
  ('san-isidro', 'Huevos'),
  ('san-isidro', 'Concentrados'),
  ('san-isidro', 'Pollitas y pollos'),
  ('san-isidro', 'Sanidad'),
  ('san-isidro', 'Empaques'),
  ('san-isidro', 'Equipos de galpón'),
  ('la-esperanza', 'Concentrados y sales'),
  ('la-esperanza', 'Medicamentos'),
  ('la-esperanza', 'Fertilizantes'),
  ('la-esperanza', 'Semillas'),
  ('la-esperanza', 'Agroquímicos'),
  ('la-esperanza', 'Equipos y herramientas'),
  ('la-cuchilla', 'Sales y minerales'),
  ('la-cuchilla', 'Concentrados'),
  ('la-cuchilla', 'Sanidad animal'),
  ('la-cuchilla', 'Cercas'),
  ('rio-bravo', 'Alevinos'),
  ('rio-bravo', 'Concentrados'),
  ('rio-bravo', 'Sanidad'),
  ('granja-cundi', 'Huevos'),
  ('granja-cundi', 'Concentrados'),
  ('granja-cundi', 'Animales'),
  ('granja-cundi', 'Sanidad'),
  ('granja-cundi', 'Materias primas'),
  ('maquiagro', 'Maquinaria'),
  ('maquiagro', 'Herramientas'),
  ('maquiagro', 'Repuestos'),
  ('maquiagro', 'Fertilizantes'),
  ('maquiagro', 'Semillas'),
  ('maquiagro', 'Empaques')
  ) AS v(aliado, nombre)
 WHERE s.id = md5('zuagro-catalogo-demo:' || v.aliado || ':' || v.nombre)::uuid;
