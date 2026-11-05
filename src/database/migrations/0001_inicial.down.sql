-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0001
-- Elimina todo lo creado por 0001_inicial.up.sql, en orden inverso de dependencias.
-- DROP TABLE no dispara los triggers de pedido_eventos: el historial se descarta junto con el esquema.
-- =============================================================================

DROP TABLE IF EXISTS registros_diarios_postura;
DROP TABLE IF EXISTS lotes_avicolas;
DROP TABLE IF EXISTS servicios;
DROP TABLE IF EXISTS profesionales;
DROP TABLE IF EXISTS viajes;
DROP TABLE IF EXISTS transportadores;

DROP TABLE IF EXISTS lista_recurrente_items;
DROP TABLE IF EXISTS listas_recurrentes;
DROP TABLE IF EXISTS favoritos;
DROP TABLE IF EXISTS cotizacion_items;
DROP TABLE IF EXISTS cotizaciones;
DROP TABLE IF EXISTS calificaciones;

DROP TABLE IF EXISTS comisiones;
DROP TABLE IF EXISTS liquidaciones;
DROP TABLE IF EXISTS comision_config;

DROP TABLE IF EXISTS pagos;
DROP TABLE IF EXISTS pedido_eventos;
DROP TABLE IF EXISTS pedido_items;
DROP TABLE IF EXISTS pedidos;

DROP TABLE IF EXISTS inventarios;
DROP TABLE IF EXISTS producto_precios_volumen;
DROP TABLE IF EXISTS producto_unidades;
DROP TABLE IF EXISTS productos;
DROP TABLE IF EXISTS aliado_cobertura;
DROP TABLE IF EXISTS aliado_categorias;
DROP TABLE IF EXISTS aliados;
DROP TABLE IF EXISTS categorias;

DROP TABLE IF EXISTS usuarios_roles;
DROP TABLE IF EXISTS usuarios;
DROP TABLE IF EXISTS roles_permisos;
DROP TABLE IF EXISTS permisos;
DROP TABLE IF EXISTS roles;

DROP TABLE IF EXISTS municipios;
DROP TABLE IF EXISTS departamentos;

DROP FUNCTION IF EXISTS pedido_eventos_solo_insercion();
DROP FUNCTION IF EXISTS distancia_km(numeric, numeric, numeric, numeric);
DROP FUNCTION IF EXISTS set_updated_at();

DROP EXTENSION IF EXISTS unaccent;
