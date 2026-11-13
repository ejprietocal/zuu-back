-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0102 · Datos de demostración de Experiencias
-- =============================================================================
-- ARCHIVO GENERADO por «npm run db:sql-experiencias». Borra SOLO lo que insertó la 0102, por id: los 14 establecimientos de
-- demostración (con sus experiencias, solicitudes y eventos, por ON DELETE CASCADE) y los 5 anfitriones de
-- demostración. Los establecimientos y usuarios reales no se tocan.
-- =============================================================================

DELETE FROM establecimientos WHERE id IN (
  '7b334e53-523c-5862-9188-9427f5daa047',
  '476cb8fa-982d-5bdf-b255-daa4af01ac58',
  '78081815-9ce0-580e-bb4b-530c86785ac5',
  'b87bcc31-4e84-5f5a-a338-9bc2ba91eb74',
  '1d3579d3-ec33-59a6-b9fd-b9dff0f8cdd6',
  'b3156619-a2ca-55e9-9256-dbdcb9ec8e01',
  'c9c62c94-8ca6-5903-ad70-48221d32a7c4',
  'ed65e0d4-1ff3-5cfb-acf9-cb3d6f741cd4',
  'b3ecefaa-4e16-5e5c-a3b9-1b0ca0bf42a2',
  'c5cb4b5f-cd30-5299-a3ea-a9a7a3822fed',
  'aaca4fec-b2ed-5d21-9bec-52f8e14a1cfd',
  '06810d25-6622-5353-8e95-0a9dd7b7b12e',
  '400ddceb-2c70-547f-9db8-e1be8079a4a7',
  '67d207a5-daf1-5ccd-9bc8-8b627d6e8a98'
);

DELETE FROM usuarios_roles WHERE usuario_id IN (
  'd0866c11-c28d-55e4-9e93-c41e43544545',
  '99ace7e7-3ffd-50c6-971a-be01a4c2faa8',
  '11bb51bc-0174-5684-a0f7-c669060fef75',
  '50df30ed-2e53-578a-9ed1-f20204e82431',
  '43f9cb80-6afc-5eda-9d64-c82198db838e'
);

DELETE FROM usuarios WHERE id IN (
  'd0866c11-c28d-55e4-9e93-c41e43544545',
  '99ace7e7-3ffd-50c6-971a-be01a4c2faa8',
  '11bb51bc-0174-5684-a0f7-c669060fef75',
  '50df30ed-2e53-578a-9ed1-f20204e82431',
  '43f9cb80-6afc-5eda-9d64-c82198db838e'
);
