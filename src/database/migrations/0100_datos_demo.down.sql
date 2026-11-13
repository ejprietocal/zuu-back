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
-- Si se regenera, construirDown() las incluye solo (lista dinámica de tablas de negocio).
-- =============================================================================

ALTER TABLE public.pedido_eventos DISABLE TRIGGER USER;

TRUNCATE TABLE
  public.aliado_categorias,
  public.aliado_cobertura,
  public.aliados,
  public.calificaciones,
  public.categorias,
  public.comision_config,
  public.comisiones,
  public.cotizacion_items,
  public.cotizaciones,
  public.departamentos,
  public.establecimiento_eventos,
  public.establecimientos,
  public.experiencia_solicitudes,
  public.experiencias,
  public.favoritos,
  public.inventarios,
  public.liquidaciones,
  public.lista_recurrente_items,
  public.listas_recurrentes,
  public.lotes_avicolas,
  public.municipios,
  public.pagos,
  public.pedido_eventos,
  public.pedido_items,
  public.pedidos,
  public.producto_precios_volumen,
  public.producto_unidades,
  public.productos,
  public.profesional_contactos,
  public.profesional_municipios,
  public.profesionales,
  public.registros_diarios_postura,
  public.servicios,
  public.transportadores,
  public.usuarios,
  public.usuarios_roles,
  public.viajes;

ALTER TABLE public.pedido_eventos ENABLE TRIGGER USER;
