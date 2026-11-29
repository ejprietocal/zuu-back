-- =============================================================================
-- Zu Agro · Migración 0108 · Secciones de demostración del catálogo de cada tienda
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-catalogo»
-- (src/database/seeds/catalogo-sql.ts) a partir de src/database/seeds/data/catalogo-demo.json, el dataset canónico que el
-- mock del front usa con una copia idéntica. Mismo JSON = mismo archivo, byte a byte.
--
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\./) la omite con
-- INCLUIR_DATOS_DEMO=false. Corre DESPUÉS de la 0100 (necesita sus tiendas y productos) y de la 0007 (tabla
-- `catalogo_secciones` y columna `productos.seccion_id`).
--
-- Contenido
--   * 30 secciones en 6 tiendas (san-isidro, la-esperanza, la-cuchilla, rio-bravo, granja-cundi, maquiagro).
--   * 144 prefijos de nombre para asignar los productos (gana la primera sección, en su orden).
--
-- No pisa nada: una sección que ya exista con el mismo nombre se respeta y solo se asignan productos sin sección.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Secciones (id fijo = md5 del slug y el nombre; las tiendas que no existan se omiten)
-- -----------------------------------------------------------------------------

INSERT INTO catalogo_secciones (id, aliado_id, nombre, orden)
SELECT md5('zuagro-catalogo-demo:' || v.aliado || ':' || v.nombre)::uuid, a.id, v.nombre, v.orden
  FROM (VALUES
  ('san-isidro', 'Huevos', 1),
  ('san-isidro', 'Concentrados', 2),
  ('san-isidro', 'Pollitas y pollos', 3),
  ('san-isidro', 'Sanidad', 4),
  ('san-isidro', 'Empaques', 5),
  ('san-isidro', 'Equipos de galpón', 6),
  ('la-esperanza', 'Concentrados y sales', 1),
  ('la-esperanza', 'Medicamentos', 2),
  ('la-esperanza', 'Fertilizantes', 3),
  ('la-esperanza', 'Semillas', 4),
  ('la-esperanza', 'Agroquímicos', 5),
  ('la-esperanza', 'Equipos y herramientas', 6),
  ('la-cuchilla', 'Sales y minerales', 1),
  ('la-cuchilla', 'Concentrados', 2),
  ('la-cuchilla', 'Sanidad animal', 3),
  ('la-cuchilla', 'Cercas', 4),
  ('rio-bravo', 'Alevinos', 1),
  ('rio-bravo', 'Concentrados', 2),
  ('rio-bravo', 'Sanidad', 3),
  ('granja-cundi', 'Huevos', 1),
  ('granja-cundi', 'Concentrados', 2),
  ('granja-cundi', 'Animales', 3),
  ('granja-cundi', 'Sanidad', 4),
  ('granja-cundi', 'Materias primas', 5),
  ('maquiagro', 'Maquinaria', 1),
  ('maquiagro', 'Herramientas', 2),
  ('maquiagro', 'Repuestos', 3),
  ('maquiagro', 'Fertilizantes', 4),
  ('maquiagro', 'Semillas', 5),
  ('maquiagro', 'Empaques', 6)
  ) AS v(aliado, nombre, orden)
  JOIN aliados a ON a.slug = v.aliado
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Productos: cada uno a la primera sección (en orden) con un prefijo de su nombre sin tildes
-- -----------------------------------------------------------------------------

UPDATE productos p
   SET seccion_id = m.seccion_id
  FROM (
    SELECT DISTINCT ON (x.id) x.id, s.id AS seccion_id
      FROM (VALUES
  ('san-isidro', 'Huevos', 1, 'huevo'),
  ('san-isidro', 'Concentrados', 2, 'concentrado'),
  ('san-isidro', 'Pollitas y pollos', 3, 'pollita'),
  ('san-isidro', 'Pollitas y pollos', 3, 'pollito'),
  ('san-isidro', 'Pollitas y pollos', 3, 'pollo'),
  ('san-isidro', 'Sanidad', 4, 'vacuna'),
  ('san-isidro', 'Sanidad', 4, 'desinfectante'),
  ('san-isidro', 'Sanidad', 4, 'rodenticida'),
  ('san-isidro', 'Sanidad', 4, 'acidificante'),
  ('san-isidro', 'Sanidad', 4, 'jabon'),
  ('san-isidro', 'Sanidad', 4, 'desparasitante'),
  ('san-isidro', 'Empaques', 5, 'bandeja'),
  ('san-isidro', 'Empaques', 5, 'estuche'),
  ('san-isidro', 'Empaques', 5, 'etiquetas'),
  ('san-isidro', 'Empaques', 5, 'costal'),
  ('san-isidro', 'Empaques', 5, 'bolsa'),
  ('san-isidro', 'Empaques', 5, 'cinta'),
  ('san-isidro', 'Empaques', 5, 'hilo'),
  ('san-isidro', 'Empaques', 5, 'canastilla'),
  ('san-isidro', 'Empaques', 5, 'estiba'),
  ('san-isidro', 'Equipos de galpón', 6, 'comedero'),
  ('san-isidro', 'Equipos de galpón', 6, 'nido'),
  ('san-isidro', 'Equipos de galpón', 6, 'termometro'),
  ('san-isidro', 'Equipos de galpón', 6, 'campana'),
  ('san-isidro', 'Equipos de galpón', 6, 'cortina'),
  ('san-isidro', 'Equipos de galpón', 6, 'bascula'),
  ('san-isidro', 'Equipos de galpón', 6, 'linea de bebederos'),
  ('san-isidro', 'Equipos de galpón', 6, 'balanza'),
  ('la-esperanza', 'Concentrados y sales', 1, 'concentrado'),
  ('la-esperanza', 'Concentrados y sales', 1, 'sal '),
  ('la-esperanza', 'Concentrados y sales', 1, 'salvado'),
  ('la-esperanza', 'Concentrados y sales', 1, 'harina'),
  ('la-esperanza', 'Concentrados y sales', 1, 'bicarbonato'),
  ('la-esperanza', 'Medicamentos', 2, 'vacuna'),
  ('la-esperanza', 'Medicamentos', 2, 'ivermectina'),
  ('la-esperanza', 'Medicamentos', 2, 'oxitetraciclina'),
  ('la-esperanza', 'Medicamentos', 2, 'antimastitico'),
  ('la-esperanza', 'Medicamentos', 2, 'desparasitante'),
  ('la-esperanza', 'Medicamentos', 2, 'vitaminas'),
  ('la-esperanza', 'Medicamentos', 2, 'desinfectante'),
  ('la-esperanza', 'Fertilizantes', 3, 'fertilizante'),
  ('la-esperanza', 'Fertilizantes', 3, 'urea'),
  ('la-esperanza', 'Fertilizantes', 3, 'nitrato'),
  ('la-esperanza', 'Fertilizantes', 3, 'abono'),
  ('la-esperanza', 'Fertilizantes', 3, 'gallinaza'),
  ('la-esperanza', 'Fertilizantes', 3, 'cal '),
  ('la-esperanza', 'Semillas', 4, 'semilla'),
  ('la-esperanza', 'Semillas', 4, 'esquejes'),
  ('la-esperanza', 'Semillas', 4, 'turba'),
  ('la-esperanza', 'Agroquímicos', 5, 'fungicida'),
  ('la-esperanza', 'Agroquímicos', 5, 'insecticida'),
  ('la-esperanza', 'Agroquímicos', 5, 'acaricida'),
  ('la-esperanza', 'Agroquímicos', 5, 'coadyuvante'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'guadana'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'fumigadora'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'pulverizador'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'motobomba'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'electrobomba'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'motosierra'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'machete'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'desgranadora'),
  ('la-esperanza', 'Equipos y herramientas', 6, 'hidrolavadora'),
  ('la-cuchilla', 'Sales y minerales', 1, 'sal '),
  ('la-cuchilla', 'Sales y minerales', 1, 'bloque'),
  ('la-cuchilla', 'Sales y minerales', 1, 'bicarbonato'),
  ('la-cuchilla', 'Sales y minerales', 1, 'melaza'),
  ('la-cuchilla', 'Concentrados', 2, 'concentrado'),
  ('la-cuchilla', 'Sanidad animal', 3, 'desparasitante'),
  ('la-cuchilla', 'Sanidad animal', 3, 'hierro'),
  ('la-cuchilla', 'Cercas', 4, 'electrificador'),
  ('la-cuchilla', 'Cercas', 4, 'alambre'),
  ('la-cuchilla', 'Cercas', 4, 'grapas'),
  ('rio-bravo', 'Alevinos', 1, 'alevino'),
  ('rio-bravo', 'Concentrados', 2, 'concentrado'),
  ('rio-bravo', 'Sanidad', 3, 'antiparasitario'),
  ('rio-bravo', 'Sanidad', 3, 'formalina'),
  ('rio-bravo', 'Sanidad', 3, 'cal '),
  ('granja-cundi', 'Huevos', 1, 'huevo'),
  ('granja-cundi', 'Concentrados', 2, 'concentrado'),
  ('granja-cundi', 'Animales', 3, 'lechon'),
  ('granja-cundi', 'Animales', 3, 'cerdo'),
  ('granja-cundi', 'Animales', 3, 'cerda'),
  ('granja-cundi', 'Animales', 3, 'alevino'),
  ('granja-cundi', 'Sanidad', 4, 'vacuna'),
  ('granja-cundi', 'Sanidad', 4, 'desparasitante'),
  ('granja-cundi', 'Sanidad', 4, 'antibiotico'),
  ('granja-cundi', 'Sanidad', 4, 'desinfectante'),
  ('granja-cundi', 'Sanidad', 4, 'vitaminas'),
  ('granja-cundi', 'Sanidad', 4, 'probiotico'),
  ('granja-cundi', 'Sanidad', 4, 'antidiarreico'),
  ('granja-cundi', 'Sanidad', 4, 'acidificante'),
  ('granja-cundi', 'Sanidad', 4, 'insecticida'),
  ('granja-cundi', 'Sanidad', 4, 'rodenticida'),
  ('granja-cundi', 'Sanidad', 4, 'azul de metileno'),
  ('granja-cundi', 'Materias primas', 5, 'lisina'),
  ('granja-cundi', 'Materias primas', 5, 'metionina'),
  ('granja-cundi', 'Materias primas', 5, 'salvado'),
  ('granja-cundi', 'Materias primas', 5, 'torta'),
  ('granja-cundi', 'Materias primas', 5, 'maiz'),
  ('granja-cundi', 'Materias primas', 5, 'harina'),
  ('maquiagro', 'Maquinaria', 1, 'guadana'),
  ('maquiagro', 'Maquinaria', 1, 'fumigadora'),
  ('maquiagro', 'Maquinaria', 1, 'pulverizador'),
  ('maquiagro', 'Maquinaria', 1, 'motobomba'),
  ('maquiagro', 'Maquinaria', 1, 'electrobomba'),
  ('maquiagro', 'Maquinaria', 1, 'planta electrica'),
  ('maquiagro', 'Maquinaria', 1, 'motosierra'),
  ('maquiagro', 'Maquinaria', 1, 'hidrolavadora'),
  ('maquiagro', 'Maquinaria', 1, 'molino'),
  ('maquiagro', 'Maquinaria', 1, 'desgranadora'),
  ('maquiagro', 'Maquinaria', 1, 'empacadora'),
  ('maquiagro', 'Maquinaria', 1, 'selladora'),
  ('maquiagro', 'Maquinaria', 1, 'pasteurizador'),
  ('maquiagro', 'Maquinaria', 1, 'deshidratador'),
  ('maquiagro', 'Herramientas', 2, 'machete'),
  ('maquiagro', 'Herramientas', 2, 'pala'),
  ('maquiagro', 'Herramientas', 2, 'tijera'),
  ('maquiagro', 'Herramientas', 2, 'carretilla'),
  ('maquiagro', 'Repuestos', 3, 'disco'),
  ('maquiagro', 'Repuestos', 3, 'nylon'),
  ('maquiagro', 'Repuestos', 3, 'filtro'),
  ('maquiagro', 'Repuestos', 3, 'cabezal'),
  ('maquiagro', 'Repuestos', 3, 'cadena'),
  ('maquiagro', 'Repuestos', 3, 'sable'),
  ('maquiagro', 'Repuestos', 3, 'kit'),
  ('maquiagro', 'Repuestos', 3, 'bujia'),
  ('maquiagro', 'Repuestos', 3, 'arnes'),
  ('maquiagro', 'Fertilizantes', 4, 'fertilizante'),
  ('maquiagro', 'Fertilizantes', 4, 'urea'),
  ('maquiagro', 'Fertilizantes', 4, 'dap '),
  ('maquiagro', 'Fertilizantes', 4, 'nitrato'),
  ('maquiagro', 'Fertilizantes', 4, 'cal '),
  ('maquiagro', 'Fertilizantes', 4, 'humus'),
  ('maquiagro', 'Fertilizantes', 4, 'cascarilla'),
  ('maquiagro', 'Semillas', 5, 'semilla'),
  ('maquiagro', 'Semillas', 5, 'bandejas de germinacion'),
  ('maquiagro', 'Empaques', 6, 'bandeja de carton'),
  ('maquiagro', 'Empaques', 6, 'estuche'),
  ('maquiagro', 'Empaques', 6, 'costal'),
  ('maquiagro', 'Empaques', 6, 'bolsa'),
  ('maquiagro', 'Empaques', 6, 'cinta'),
  ('maquiagro', 'Empaques', 6, 'hilo'),
  ('maquiagro', 'Empaques', 6, 'canastilla'),
  ('maquiagro', 'Empaques', 6, 'estiba')
      ) AS v(aliado, seccion, orden, prefijo)
      JOIN aliados a ON a.slug = v.aliado
      JOIN catalogo_secciones s ON s.aliado_id = a.id AND lower(s.nombre) = lower(v.seccion)
      JOIN productos x ON x.aliado_id = a.id AND starts_with(unaccent(lower(x.nombre)), v.prefijo)
     WHERE x.seccion_id IS NULL
     ORDER BY x.id, v.orden, length(v.prefijo) DESC
  ) m
 WHERE p.id = m.id;
