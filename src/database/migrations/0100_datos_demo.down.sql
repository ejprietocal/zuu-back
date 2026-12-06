-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0100 · Datos de demostración
-- =============================================================================
-- ¡¡¡ADVERTENCIA!!! Este script BORRA TODOS los datos de negocio de la base (usuarios, tiendas, productos, pedidos,
-- comisiones, calificaciones…), incluidos los que NO vengan de esta migración y el juego base sembrado con
-- «npm run seed». Solo conserva el esquema y los datos de referencia de la migración 0001 (roles, permisos y roles_permisos).
-- Úsalo únicamente en desarrollo.
--
-- pedido_eventos es de solo-inserción (triggers que rechazan UPDATE/DELETE/TRUNCATE): se desactivan sus triggers
-- de usuario durante el vaciado y se reactivan al terminar, todo dentro de la transacción del migrador.
-- Archivo generado por «npm run db:sql-demo». Ajuste a mano en la Entrega 2A: la lista del TRUNCATE incluye
-- profesional_contactos y profesional_municipios (tablas de la 0003 con FK a tablas de esta lista; sin ellas, TRUNCATE falla). Ajuste de
-- Experiencias: incluye también establecimientos, experiencias, experiencia_solicitudes y establecimiento_eventos (tablas de la 0004).
-- Membresías: incluye membresia_pagos, membresia_planes y membresias (tablas de la 0005; membresia_config es configuración y no se vacía).
-- Catálogo por tienda: incluye catalogo_secciones (tabla de la 0007, con FK a aliados).
-- Transporte: incluye transportador_zonas y flete_solicitudes (tablas de la 0008, con FK a transportadores y municipios).
-- Fotos de categorías: incluye categoria_imagenes (tabla de la 0010, con FK a categorias y usuarios).
-- Portada: incluye portada_slide_imagenes (tabla de la 0011, con FK a usuarios). portada_config y portada_slides son
-- configuración y contenido del carrusel (sin FK a tablas de esta lista): no se vacían.
-- El vaciado es dinámico: solo trunca las tablas de esta lista que existen (ver el bloque DO más abajo).
-- Si se regenera, construirDown() las incluye solo (lista dinámica de tablas de negocio).
-- =============================================================================

ALTER TABLE public.pedido_eventos DISABLE TRIGGER USER;

-- La lista de tablas es estática, pero el vaciado solo incluye las que existen: así esta reversión sirve con o sin las migraciones
-- posteriores (0004 Experiencias, 0005 Membresías, 0103 retiro de comisiones…), que agregan o quitan tablas con FK a las de esta lista.
-- (TRUNCATE falla si una tabla con FK a otra de la lista no se incluye, y falla si se nombra una que no existe.)
DO $$
DECLARE
  tablas text;
BEGIN
  SELECT string_agg(t, ', ' ORDER BY t) INTO tablas
    FROM unnest(ARRAY[
      'public.aliado_categorias',
      'public.aliado_cobertura',
      'public.aliados',
      'public.calificaciones',
      'public.catalogo_secciones',
      'public.categoria_imagenes',
      'public.categorias',
      'public.comision_config',
      'public.comisiones',
      'public.cotizacion_items',
      'public.cotizaciones',
      'public.departamentos',
      'public.establecimiento_eventos',
      'public.establecimientos',
      'public.experiencia_solicitudes',
      'public.experiencias',
      'public.favoritos',
      'public.flete_solicitudes',
      'public.inventarios',
      'public.liquidaciones',
      'public.lista_recurrente_items',
      'public.listas_recurrentes',
      'public.lotes_avicolas',
      'public.membresia_pagos',
      'public.membresia_planes',
      'public.membresias',
      'public.municipios',
      'public.pagos',
      'public.pedido_eventos',
      'public.pedido_items',
      'public.pedidos',
      'public.portada_slide_imagenes',
      'public.producto_precios_volumen',
      'public.producto_unidades',
      'public.productos',
      'public.profesional_contactos',
      'public.profesional_municipios',
      'public.profesionales',
      'public.registros_diarios_postura',
      'public.servicios',
      'public.transportador_zonas',
      'public.transportadores',
      'public.usuarios',
      'public.usuarios_roles',
      'public.viajes'
    ]) AS t
   WHERE to_regclass(t) IS NOT NULL;
  EXECUTE 'TRUNCATE TABLE ' || tablas;
END
$$;

ALTER TABLE public.pedido_eventos ENABLE TRIGGER USER;
