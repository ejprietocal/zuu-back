-- =============================================================================
-- Zu Agro · Reversión de la migración 0109 · Transporte: datos de demostración
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-transporte» desde
-- src/database/seeds/data/transporte.json (copia idéntica en el mock de zuu-front). Una prueba exige que esté al día.
-- Borra por id las solicitudes de la demostración, quita sus zonas y vacía el perfil público que siga igual al de la demostración.
-- Migración de datos de demostración: con INCLUIR_DATOS_DEMO=false el migrador la omite.
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================

DELETE FROM flete_solicitudes WHERE id IN (
  '7a3f0109-0000-4000-8000-000000000001',
  '7a3f0109-0000-4000-8000-000000000002',
  '7a3f0109-0000-4000-8000-000000000003',
  '7a3f0109-0000-4000-8000-000000000004',
  '7a3f0109-0000-4000-8000-000000000005',
  '7a3f0109-0000-4000-8000-000000000006',
  '7a3f0109-0000-4000-8000-000000000007',
  '7a3f0109-0000-4000-8000-000000000008',
  '7a3f0109-0000-4000-8000-000000000009'
);

DELETE FROM transportador_zonas z
 USING (VALUES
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
 WHERE z.transportador_id = v.transportador_id::uuid
   AND z.departamento_id = v.departamento_id::uuid
   AND z.municipio_id IS NOT DISTINCT FROM v.municipio_id::uuid;

UPDATE transportadores t
   SET vehiculo = NULL, descripcion = '', telefono = NULL, whatsapp = NULL, foto = NULL, verificado = false, verificado_en = NULL
  FROM (VALUES
  ('0ca92230-b562-5379-b970-ff881e7feade', 'Turbo con carrocería ganadera y rampa para ganado en pie, cerdos y bultos de concentrado en el Meta y el Casanare. Viajes a Bogotá entre semana. La guía sanitaria de movilización (ICA) la tramita el cliente.'),
  ('21841027-4dda-540c-88a7-2db0adf394cb', 'Llevamos cosecha, flores y lácteos de la Sabana de Bogotá a Corabastos, Paloquemao y las plantas de acopio. Carga en canastillas o bultos, salidas desde las 4 a. m.'),
  ('840e800e-11e2-5f26-bb5e-0e9e90d57711', 'Cosecha de café, arroz y frutas desde el Huila hacia Ibagué y el Espinal; de regreso traemos abonos y concentrado. Camión sencillo con carpa y estacas.'),
  ('854e82fa-20d6-5364-bc6b-d8f9b29cf9dd', 'Entregas rápidas de insumos, frutas y cajas de pollitos en Cali y los municipios vecinos. Ideal para cargas pequeñas y urgentes del mismo día; camioneta con carpa contra la lluvia.'),
  ('c7f40409-7ec7-5eb7-add0-f387346e3f44', 'Fletes de concentrado, insumos agrícolas, huevo en cubetas y aves en guacales entre Medellín, el Oriente y el Norte antioqueño. Salidas fijas martes, jueves y sábado; viajes a Santander con dos días de anticipación. Ayudamos con el cargue y el descargue.')
       ) AS v(id, descripcion)
 WHERE t.id = v.id::uuid AND t.descripcion = v.descripcion;
