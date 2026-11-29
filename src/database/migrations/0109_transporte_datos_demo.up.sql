-- =============================================================================
-- Zu Agro · Migración 0109 · Transporte: perfiles, zonas y solicitudes de demostración
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-transporte» desde
-- src/database/seeds/data/transporte.json (copia idéntica en el mock de zuu-front). Una prueba exige que esté al día.
-- Completa el perfil público de los 5 transportadores de la 0100, agrega 26 zonas y 9 solicitudes de flete.
-- Migración de datos de demostración: con INCLUIR_DATOS_DEMO=false el migrador la omite.
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Perfil público (solo si el transportador todavía no lo llenó)
-- -----------------------------------------------------------------------------

UPDATE transportadores
   SET vehiculo = 'turbo',
       descripcion = 'Turbo con carrocería ganadera y rampa para ganado en pie, cerdos y bultos de concentrado en el Meta y el Casanare. Viajes a Bogotá entre semana. La guía sanitaria de movilización (ICA) la tramita el cliente.',
       telefono = '+57 318 555 3751',
       whatsapp = '573185553751',
       foto = NULL,
       verificado = true,
       verificado_en = now() - make_interval(days => 60)
 WHERE id = '0ca92230-b562-5379-b970-ff881e7feade'::uuid AND vehiculo IS NULL; -- Transportes Llanos

UPDATE transportadores
   SET vehiculo = 'camion_pequeno',
       descripcion = 'Llevamos cosecha, flores y lácteos de la Sabana de Bogotá a Corabastos, Paloquemao y las plantas de acopio. Carga en canastillas o bultos, salidas desde las 4 a. m.',
       telefono = '+57 317 555 3744',
       whatsapp = '573175553744',
       foto = NULL,
       verificado = false,
       verificado_en = NULL
 WHERE id = '21841027-4dda-540c-88a7-2db0adf394cb'::uuid AND vehiculo IS NULL; -- Fletes Sabana

UPDATE transportadores
   SET vehiculo = 'camion_sencillo',
       descripcion = 'Cosecha de café, arroz y frutas desde el Huila hacia Ibagué y el Espinal; de regreso traemos abonos y concentrado. Camión sencillo con carpa y estacas.',
       telefono = '+57 320 555 3765',
       whatsapp = '573205553765',
       foto = NULL,
       verificado = false,
       verificado_en = NULL
 WHERE id = '840e800e-11e2-5f26-bb5e-0e9e90d57711'::uuid AND vehiculo IS NULL; -- Fletes Huila

UPDATE transportadores
   SET vehiculo = 'camioneta',
       descripcion = 'Entregas rápidas de insumos, frutas y cajas de pollitos en Cali y los municipios vecinos. Ideal para cargas pequeñas y urgentes del mismo día; camioneta con carpa contra la lluvia.',
       telefono = '+57 319 555 3758',
       whatsapp = '573195553758',
       foto = NULL,
       verificado = false,
       verificado_en = NULL
 WHERE id = '854e82fa-20d6-5364-bc6b-d8f9b29cf9dd'::uuid AND vehiculo IS NULL; -- Carga Pacífico

UPDATE transportadores
   SET vehiculo = 'camion_pequeno',
       descripcion = 'Fletes de concentrado, insumos agrícolas, huevo en cubetas y aves en guacales entre Medellín, el Oriente y el Norte antioqueño. Salidas fijas martes, jueves y sábado; viajes a Santander con dos días de anticipación. Ayudamos con el cargue y el descargue.',
       telefono = '+57 314 555 0301',
       whatsapp = '573145550301',
       foto = NULL,
       verificado = true,
       verificado_en = now() - make_interval(days => 180)
 WHERE id = 'c7f40409-7ec7-5eb7-add0-f387346e3f44'::uuid AND vehiculo IS NULL; -- Transportes Agudelo

-- -----------------------------------------------------------------------------
-- 2. Zonas de servicio (municipio NULL = todo el departamento). Omite lo que no exista y no duplica.
-- -----------------------------------------------------------------------------

INSERT INTO transportador_zonas (transportador_id, departamento_id, municipio_id)
SELECT t.id, dp.id, m.id
  FROM (VALUES
  ('0ca92230-b562-5379-b970-ff881e7feade', '3a86aa11-000e-5acb-a469-6d1b12898d77', NULL),
  ('0ca92230-b562-5379-b970-ff881e7feade', '7724bc13-cb68-5769-940c-2cede3a5d473', 'a27054bf-9d13-523a-b933-70e74bce5905'),
  ('0ca92230-b562-5379-b970-ff881e7feade', '7724bc13-cb68-5769-940c-2cede3a5d473', 'd1138e36-15bd-5623-979f-d09fde7fca8a'),
  ('0ca92230-b562-5379-b970-ff881e7feade', '67dbf60e-ad5e-5d13-9bdb-52570ee41fc0', '74b8edf8-c764-52d1-8337-db4d56a95ce0'),
  ('21841027-4dda-540c-88a7-2db0adf394cb', '67dbf60e-ad5e-5d13-9bdb-52570ee41fc0', NULL),
  ('21841027-4dda-540c-88a7-2db0adf394cb', 'bb06d059-d15c-5f26-86bd-f70e076eff18', NULL),
  ('840e800e-11e2-5f26-bb5e-0e9e90d57711', '848e6027-8194-5674-91ab-8388055ed2ac', NULL),
  ('840e800e-11e2-5f26-bb5e-0e9e90d57711', '41317602-78a7-50f0-9104-00a5e7364728', '7b126c28-742f-5b5a-8687-cfa55722a4c8'),
  ('840e800e-11e2-5f26-bb5e-0e9e90d57711', '41317602-78a7-50f0-9104-00a5e7364728', 'f20ac702-224b-5417-bc56-259bd92cadaf'),
  ('854e82fa-20d6-5364-bc6b-d8f9b29cf9dd', '56c35c7b-03d2-50fe-9bf9-f2d927dcc295', 'e9f3f212-a3a4-547d-a8a0-161d585724ef'),
  ('854e82fa-20d6-5364-bc6b-d8f9b29cf9dd', '56c35c7b-03d2-50fe-9bf9-f2d927dcc295', 'bd827ed9-1158-5d2c-ab7d-16090991b97a'),
  ('854e82fa-20d6-5364-bc6b-d8f9b29cf9dd', '56c35c7b-03d2-50fe-9bf9-f2d927dcc295', 'e2e12e34-1132-5615-9ac9-7bbdd5d32804'),
  ('854e82fa-20d6-5364-bc6b-d8f9b29cf9dd', '56c35c7b-03d2-50fe-9bf9-f2d927dcc295', '0af7dc75-5720-53ec-a38a-fc1a55b7c737'),
  ('854e82fa-20d6-5364-bc6b-d8f9b29cf9dd', '56c35c7b-03d2-50fe-9bf9-f2d927dcc295', '6db2f43c-3cc2-57ec-9b2b-27c2851ca901'),
  ('854e82fa-20d6-5364-bc6b-d8f9b29cf9dd', '56c35c7b-03d2-50fe-9bf9-f2d927dcc295', 'ea528e47-b89b-5fd0-94c1-857001ac7898'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '4ab273b4-ae5f-56a2-add6-544657ae311a', '869a65af-1b8c-529b-a6cd-d47b73efd805'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '4ab273b4-ae5f-56a2-add6-544657ae311a', 'de8f8dcd-be59-59a6-962e-69c3004a791b'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '4ab273b4-ae5f-56a2-add6-544657ae311a', 'db1b54bb-ca1e-50c3-b89d-453c66263249'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '4ab273b4-ae5f-56a2-add6-544657ae311a', 'd0546589-00ec-52ae-9faf-b13b405efadd'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '4ab273b4-ae5f-56a2-add6-544657ae311a', '5db320e8-1477-5fa7-aae2-88411befda25'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '4ab273b4-ae5f-56a2-add6-544657ae311a', 'de3464a6-5e44-5d2e-8769-bdae0d0c12f3'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '4ab273b4-ae5f-56a2-add6-544657ae311a', '92c6ff23-29d7-5a7c-a815-d5f5fd6c611f'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '4ab273b4-ae5f-56a2-add6-544657ae311a', 'f1e17150-3ac9-5dbc-bdfb-5a7702774eb4'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '0db7ec8c-0f28-5079-9bec-a71bc36f8a15', '264d07de-9ee0-51cc-bf5c-55c94157f58b'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '0db7ec8c-0f28-5079-9bec-a71bc36f8a15', 'bde2378c-6c27-5749-bb80-fa3fc057f7bd'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', '0db7ec8c-0f28-5079-9bec-a71bc36f8a15', '21da7ff8-bf3f-5949-a2db-0e48b198ba2b')
       ) AS v(transportador_id, departamento_id, municipio_id)
  JOIN transportadores t ON t.id = v.transportador_id::uuid
  JOIN departamentos dp ON dp.id = v.departamento_id::uuid
  LEFT JOIN municipios m ON m.id = v.municipio_id::uuid AND m.departamento_id = dp.id
 WHERE v.municipio_id IS NULL OR m.id IS NOT NULL
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Solicitudes de flete (fechas relativas a hoy, día de America/Bogota)
-- -----------------------------------------------------------------------------

INSERT INTO flete_solicitudes (id, transportador_id, nombre, telefono, origen_municipio_id, destino_municipio_id, fecha,
                               tipo_carga, peso_kg, notas, acepta_datos, estado, nota_interna, atendida_en, created_at, updated_at)
SELECT v.id::uuid, t.id, v.nombre, v.telefono, o.id, de.id,
       (now() AT TIME ZONE 'America/Bogota')::date + v.fecha_en_dias,
       v.tipo_carga, v.peso_kg, v.notas, true, v.estado, v.nota_interna,
       CASE WHEN v.atendida_horas IS NULL THEN NULL
            ELSE now() - make_interval(hours => v.hace_horas) + make_interval(hours => v.atendida_horas) END,
       now() - make_interval(hours => v.hace_horas),
       now() - make_interval(hours => v.hace_horas) + make_interval(hours => COALESCE(v.atendida_horas, 0))
  FROM (VALUES
  ('7a3f0109-0000-4000-8000-000000000001', 'c7f40409-7ec7-5eb7-add0-f387346e3f44', 'Luz Marina Gómez', '+57 310 555 0142', 'de8f8dcd-be59-59a6-962e-69c3004a791b', '869a65af-1b8c-529b-a6cd-d47b73efd805', 2, 'cosecha', 1200::integer, 'Son 40 canastillas de mora y fresa para la Central Mayorista. Salimos de la vereda Cimarronas a las 5 a. m.', 'nueva', '', 3, NULL::integer),
  ('7a3f0109-0000-4000-8000-000000000002', 'c7f40409-7ec7-5eb7-add0-f387346e3f44', 'Jairo Alberto Zapata', '+57 311 555 0187', 'de3464a6-5e44-5d2e-8769-bdae0d0c12f3', 'de8f8dcd-be59-59a6-962e-69c3004a791b', 4, 'animales_vivos', 1100::integer, 'Traslado de 3 novillas de levante. La finca tiene embarcadero.', 'nueva', '', 20, NULL::integer),
  ('7a3f0109-0000-4000-8000-000000000003', 'c7f40409-7ec7-5eb7-add0-f387346e3f44', 'Diana Patricia Ruiz', '+57 316 555 0210', '21da7ff8-bf3f-5949-a2db-0e48b198ba2b', '264d07de-9ee0-51cc-bf5c-55c94157f58b', 6, 'cosecha', 2500::integer, 'Unos 50 bultos de naranja. Puedo ajustar la fecha si coincide con su viaje a Santander.', 'nueva', '', 30, NULL::integer),
  ('7a3f0109-0000-4000-8000-000000000004', 'c7f40409-7ec7-5eb7-add0-f387346e3f44', 'Hernán Ospina', '+57 312 555 0233', '869a65af-1b8c-529b-a6cd-d47b73efd805', 'd0546589-00ec-52ae-9faf-b13b405efadd', 1, 'concentrado_insumos', 2000::integer, '40 bultos de concentrado para pollo de engorde, recogida en la bodega de la Autopista Sur.', 'atendida', 'Confirmado para el jueves a las 6 a. m. por $380.000.', 72, 2::integer),
  ('7a3f0109-0000-4000-8000-000000000005', 'c7f40409-7ec7-5eb7-add0-f387346e3f44', 'Gloria Restrepo', '+57 313 555 0256', 'db1b54bb-ca1e-50c3-b89d-453c66263249', '869a65af-1b8c-529b-a6cd-d47b73efd805', -6, 'maquinaria_equipos', 450::integer, 'Una guadaña y una motobomba para el taller de reparación.', 'atendida', 'Entregado sin novedad.', 200, 5::integer),
  ('7a3f0109-0000-4000-8000-000000000006', 'c7f40409-7ec7-5eb7-add0-f387346e3f44', 'Jorge Iván Cano', '+57 315 555 0279', '869a65af-1b8c-529b-a6cd-d47b73efd805', '264d07de-9ee0-51cc-bf5c-55c94157f58b', 10, 'refrigerada', 3000::integer, 'Necesito furgón refrigerado para pollo en canal.', 'descartada', 'No tenemos furgón refrigerado; le recomendamos otra empresa.', 50, 1::integer),
  ('7a3f0109-0000-4000-8000-000000000007', '0ca92230-b562-5379-b970-ff881e7feade', 'Óscar Rey', '+57 321 555 0302', '3e6fad1a-1cc1-59fc-9e50-f0a3cdf2a120', '74b8edf8-c764-52d1-8337-db4d56a95ce0', 3, 'animales_vivos', 1300::integer, '12 cerdos de engorde para la planta de beneficio.', 'nueva', '', 8, NULL::integer),
  ('7a3f0109-0000-4000-8000-000000000008', '0ca92230-b562-5379-b970-ff881e7feade', 'Marta Lucía Pardo', '+57 322 555 0325', '750d40eb-6868-5def-9517-cb04e9acf842', '3e6fad1a-1cc1-59fc-9e50-f0a3cdf2a120', -3, 'concentrado_insumos', 3000::integer, '', 'atendida', 'Viaje hecho. Pagó en efectivo.', 150, 3::integer),
  ('7a3f0109-0000-4000-8000-000000000009', '854e82fa-20d6-5364-bc6b-d8f9b29cf9dd', 'Andrés Felipe Valencia', '+57 323 555 0348', 'e9f3f212-a3a4-547d-a8a0-161d585724ef', 'e2e12e34-1132-5615-9ac9-7bbdd5d32804', 1, 'concentrado_insumos', 400::integer, '10 bultos de concentrado para tilapia.', 'nueva', '', 5, NULL::integer)
       ) AS v(id, transportador_id, nombre, telefono, origen, destino, fecha_en_dias, tipo_carga, peso_kg, notas, estado,
              nota_interna, hace_horas, atendida_horas)
  JOIN transportadores t ON t.id = v.transportador_id::uuid
  JOIN municipios o ON o.id = v.origen::uuid
  JOIN municipios de ON de.id = v.destino::uuid
ON CONFLICT (id) DO NOTHING;
