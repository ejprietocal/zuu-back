-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0104 · Datos de demostración de Membresías
-- =============================================================================
-- ARCHIVO GENERADO por «npm run db:sql-membresias». Borra SOLO lo que insertó la 0104, por id: las 53 membresías de
-- demostración (con sus pagos, por ON DELETE CASCADE) y los planes de demostración que ya no tengan ninguna membresía. Las
-- membresías y los planes que el administrador haya creado después no se tocan.
-- =============================================================================

DELETE FROM membresias WHERE id IN (
  '163036c6-a841-56ba-a89d-154c980975ee',
  '6d89e897-4c0b-509a-9051-73ab9cfe9dff',
  'd8fbfb09-018f-5db4-abb2-e3a51e5624a7',
  'e39271e0-fe27-5157-9b79-3c29be8e8d3d',
  '015acb58-6e68-514d-a743-a94d984122ab',
  'fabb8024-3b5f-5dea-9793-46c71db7f03d',
  'bd404fca-49c6-57d9-b0aa-eb8ac4c75fa7',
  '34cd3ff9-8ed7-5d5c-be78-914394893537',
  'a4cf555d-fef5-5818-a833-5dc951f9e53d',
  '158d52a4-561b-58e6-be6d-14107fa38260',
  'f5cc3b78-3475-5782-a7f6-bf39f31baa62',
  'b183d25a-a6f1-5703-9324-ab39a2f52427',
  '6cc4afbd-2f61-5e70-bdbb-7b50f4dbe0e4',
  '99116bc8-bbe8-515b-8f79-2dc8006b92d8',
  '0984e105-a315-54c9-8416-d0318923449b',
  '3b813a6d-730b-5204-8ebd-1e47b41adc9c',
  'f510dc4b-fa79-5352-8656-9ee1d340fd29',
  '8139dc8d-b82b-5ccf-83c7-8076bb9503d9',
  '122ece69-76b0-5ced-b15d-3fe10d2a52ab',
  'd7b9b6e8-9389-57ad-9904-b05bbdffadf2',
  '99d9c902-b28d-5c86-ae32-136a470b7186',
  '3fee7d28-f9a5-52b7-9833-683d08bd6666',
  '22eadbfd-01c1-5cb5-8080-ea6e9b6c558c',
  'ac493c16-cf39-5406-bc34-57b789b4d9f9',
  '23a956d1-ddd3-51fc-afd0-c800b534cb38',
  '98bcbfdb-5873-5ffe-a062-9415c1c944be',
  '66ac7c96-9b00-5bc6-8e80-b395821a9d58',
  '3f5b6fec-5252-5c97-bafb-bcc472888c58',
  'ca380eda-ec8c-53fa-b615-0e25056f086a',
  'fa76b96e-5d48-5075-abd8-591408b247c8',
  '33f889b1-f3b3-55e1-9253-288d5a2b74b5',
  '47310367-cca5-5704-aab8-916adeae5501',
  'def576be-cc88-50b2-b5aa-44a56505ee37',
  '1567d900-1f79-5bee-9d44-b91c56186396',
  'b8d837ac-deb1-5650-ae75-bc326f83769e',
  'c7ae1fe9-73a5-5439-bfe0-603a668444ea',
  'd884769b-ae0d-5361-95d8-bf62a8e2997c',
  'ba9eef78-3bc1-546e-b82c-ac320a2a0be7',
  '76febb61-6895-5e58-90ab-be866bcb125b',
  'a4b0f5bd-be73-5662-ac7a-772a36bffe6c',
  'af6f4685-bb9b-50af-9448-be1f5bb2840b',
  '7b9675df-0d5a-52b7-8e3c-83cb7a8bbf1b',
  '645a2d25-cb60-52c2-90f2-3017809e099d',
  '3bb815cb-2905-51b4-8a99-14fe2a1b2653',
  '35fb18b7-7b4f-5682-8312-981d0768c1ae',
  'eb37babc-9235-5781-8e24-236c0231725b',
  'efe86a9c-6949-5974-afa2-1de67545d4ec',
  'ae02f22f-cc8c-5f5d-8c62-801bc893b448',
  'af05422e-8002-5f53-9636-8e6b8f10d1db',
  '6450e528-ac97-51f0-b914-79b7a0e5af10',
  '705ac735-464a-5a21-9ba3-7c72ba9d3306',
  '19e00597-4dc3-52e6-8699-dcab734f25e2',
  'a74ed1be-26ef-5ad0-b605-f01716644df3'
);

DELETE FROM membresia_planes p
 WHERE p.id IN (
  '58f05ea0-b7e0-536c-8280-533c9e4ad46f',
  'c7d9176f-1a17-507f-95e4-7e5978dbec4a',
  '885ef58c-0b99-5706-a2a3-910fc97fa5ef',
  '76a48e81-d4ed-519e-8b23-3454ae2f425f'
 )
   AND NOT EXISTS (SELECT 1 FROM membresias m WHERE m.plan_id = p.id);
