-- =============================================================================
-- Zu-Agroo · Migración 0001 · Esquema inicial (PostgreSQL 16)
-- =============================================================================
-- Convenciones
--   * Llaves primarias UUID (gen_random_uuid(), incluida en PostgreSQL 13+).
--   * created_at / updated_at (timestamptz) en todas las tablas; updated_at se mantiene con el trigger
--     set_updated_at(). Excepción deliberada: pedido_eventos solo tiene created_at porque es solo-inserción.
--   * Estados y catálogos cerrados con CHECK sobre TEXT (más fácil de evolucionar que un ENUM nativo).
--   * Dinero en COP: numeric(14,2). Porcentajes: numeric(5,2) (3 = 3 %).
--   * Nombres en español y snake_case; el API los expone en camelCase (aliado_id -> aliadoId).
--   * Esta migración corre dentro de una transacción (la abre el runner): si algo falla, no queda nada a medias.
-- =============================================================================

-- unaccent: búsqueda de texto tolerante a tildes («Medellin» encuentra «Medellín»).
CREATE EXTENSION IF NOT EXISTS unaccent;

-- -----------------------------------------------------------------------------
-- Funciones auxiliares
-- -----------------------------------------------------------------------------

-- Mantiene updated_at sin que la aplicación se acuerde de hacerlo. Si la sentencia ya cambió updated_at a un
-- valor explícito (p. ej. al sembrar datos históricos), se respeta.
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

-- Distancia en línea recta (km, un decimal) entre dos coordenadas: fórmula de haversine.
-- Usada por el comparador de proveedores y el filtro de cercanía.
CREATE FUNCTION distancia_km(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT round((6371 * 2 * asin(sqrt(
    power(sin(radians((lat2 - lat1)::float8) / 2), 2) +
    cos(radians(lat1::float8)) * cos(radians(lat2::float8)) * power(sin(radians((lng2 - lng1)::float8) / 2), 2)
  )))::numeric, 1)
$$;

-- =============================================================================
-- 1. Geografía
-- =============================================================================

CREATE TABLE departamentos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre      text NOT NULL UNIQUE,
  codigo_dane char(2) NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE municipios (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  departamento_id uuid NOT NULL REFERENCES departamentos(id),
  nombre          text NOT NULL,
  codigo_dane     char(5) NOT NULL UNIQUE,
  lat             numeric(9,6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng             numeric(9,6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (departamento_id, nombre)
);

-- =============================================================================
-- 2. Identidad: roles, permisos, usuarios
-- =============================================================================

CREATE TABLE roles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo      text NOT NULL UNIQUE
              CHECK (codigo IN ('comprador', 'vendedor', 'admin', 'transportador', 'profesional')),
  nombre      text NOT NULL,
  descripcion text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Catálogo de permisos finos (diseño para cuando el RBAC por rol se quede corto).
CREATE TABLE permisos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo      text NOT NULL UNIQUE,
  descripcion text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles_permisos (
  rol_id     uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permiso_id uuid NOT NULL REFERENCES permisos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rol_id, permiso_id)
);

CREATE TABLE usuarios (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre        text NOT NULL,
  email         text NOT NULL CHECK (position('@' IN email) > 1),
  telefono      text NOT NULL DEFAULT '',
  -- Hash bcrypt. Nunca se expone por la API.
  password_hash text NOT NULL,
  municipio_id  uuid NOT NULL REFERENCES municipios(id),
  -- Nombre de la finca o negocio (compradores y otros roles). Para vendedores, el de su tienda.
  finca         text,
  activo        boolean NOT NULL DEFAULT true,
  ultimo_acceso timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
-- Correo único sin distinguir mayúsculas.
CREATE UNIQUE INDEX usuarios_email_uk ON usuarios (lower(email));
CREATE INDEX usuarios_municipio_idx ON usuarios (municipio_id);

CREATE TABLE usuarios_roles (
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  rol_id     uuid NOT NULL REFERENCES roles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, rol_id)
);
CREATE INDEX usuarios_roles_rol_idx ON usuarios_roles (rol_id);

-- =============================================================================
-- 3. Catálogo: categorías, aliados (tiendas), productos
-- =============================================================================

CREATE TABLE categorias (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL UNIQUE,
  nombre      text NOT NULL,
  descripcion text NOT NULL DEFAULT '',
  -- Nombre de ícono lucide que dibuja el front.
  icono       text NOT NULL DEFAULT 'Package',
  orden       smallint NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Aliado = tienda de un vendedor. El vendedor se vincula por aliados.usuario_id (un usuario administra una tienda);
-- el aliadoId del usuario que ve el front se deriva de aquí.
CREATE TABLE aliados (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id        uuid NOT NULL UNIQUE REFERENCES usuarios(id),
  slug              text NOT NULL UNIQUE,
  nombre            text NOT NULL,
  logo              text NOT NULL DEFAULT '/logos/aliado-nuevo.svg',
  verificado        boolean NOT NULL DEFAULT false,
  municipio_id      uuid NOT NULL REFERENCES municipios(id),
  descripcion       text NOT NULL DEFAULT '',
  direccion         text NOT NULL DEFAULT '',
  telefono          text NOT NULL DEFAULT '',
  email             text NOT NULL DEFAULT '',
  horario           text NOT NULL DEFAULT '',
  metodos_pago      text[] NOT NULL DEFAULT ARRAY['transferencia'],
  estado            text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aprobado', 'suspendido')),
  visitas           integer NOT NULL DEFAULT 0 CHECK (visitas >= 0),
  lat               numeric(9,6) NOT NULL,
  lng               numeric(9,6) NOT NULL,
  -- Promedio y conteo denormalizados desde calificaciones (se recalculan al calificar).
  calificacion      numeric(2,1) NOT NULL DEFAULT 0 CHECK (calificacion BETWEEN 0 AND 5),
  num_calificaciones integer NOT NULL DEFAULT 0 CHECK (num_calificaciones >= 0),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT aliados_metodos_pago_validos
    CHECK (metodos_pago <@ ARRAY['transferencia', 'contraentrega', 'efectivo', 'acuerdo']::text[])
);
CREATE INDEX aliados_estado_idx ON aliados (estado);
CREATE INDEX aliados_municipio_idx ON aliados (municipio_id);

-- Categorías en las que vende cada aliado.
CREATE TABLE aliado_categorias (
  aliado_id    uuid NOT NULL REFERENCES aliados(id) ON DELETE CASCADE,
  categoria_id uuid NOT NULL REFERENCES categorias(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (aliado_id, categoria_id)
);
CREATE INDEX aliado_categorias_categoria_idx ON aliado_categorias (categoria_id);

-- Municipios a los que entrega cada aliado, con costo de envío por pedido y días de entrega.
CREATE TABLE aliado_cobertura (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aliado_id    uuid NOT NULL REFERENCES aliados(id) ON DELETE CASCADE,
  municipio_id uuid NOT NULL REFERENCES municipios(id),
  costo_envio  numeric(14,2) NOT NULL DEFAULT 0 CHECK (costo_envio >= 0),
  dias_entrega integer NOT NULL DEFAULT 1 CHECK (dias_entrega >= 0),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (aliado_id, municipio_id)
);
CREATE INDEX aliado_cobertura_municipio_idx ON aliado_cobertura (municipio_id);

CREATE TABLE productos (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug               text NOT NULL UNIQUE,
  aliado_id          uuid NOT NULL REFERENCES aliados(id),
  categoria_id       uuid NOT NULL REFERENCES categorias(id),
  -- Productos equivalentes de distintos proveedores comparten grupo (alimenta el comparador).
  grupo_comparacion  text NOT NULL,
  nombre             text NOT NULL,
  marca              text NOT NULL DEFAULT '',
  descripcion        text NOT NULL DEFAULT '',
  -- URL de imagen; NULL = el front dibuja una ilustración ligera por categoría.
  imagen             text,
  activo             boolean NOT NULL DEFAULT true,
  destacado          boolean NOT NULL DEFAULT false,
  calificacion       numeric(2,1) NOT NULL DEFAULT 0 CHECK (calificacion BETWEEN 0 AND 5),
  num_calificaciones integer NOT NULL DEFAULT 0 CHECK (num_calificaciones >= 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX productos_aliado_idx ON productos (aliado_id);
CREATE INDEX productos_categoria_idx ON productos (categoria_id) WHERE activo;
CREATE INDEX productos_grupo_idx ON productos (grupo_comparacion);
CREATE INDEX productos_destacados_idx ON productos (destacado) WHERE activo AND destacado;

-- Unidad de comercialización: «Cubeta x30», «Bulto 40 kg», «Millar».
CREATE TABLE producto_unidades (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_id  uuid NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  nombre       text NOT NULL,
  -- Forma corta y comparable entre proveedores: cubeta, bulto, millar...
  abreviatura  text NOT NULL,
  precio       numeric(14,2) NOT NULL CHECK (precio >= 0),
  es_principal boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (producto_id, abreviatura)
);
-- Cada producto tiene como máximo una unidad principal.
CREATE UNIQUE INDEX producto_unidades_principal_uk ON producto_unidades (producto_id) WHERE es_principal;

-- Precio por volumen: desde cantidad_minima unidades, el precio unitario es `precio`.
CREATE TABLE producto_precios_volumen (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_unidad_id  uuid NOT NULL REFERENCES producto_unidades(id) ON DELETE CASCADE,
  cantidad_minima     integer NOT NULL CHECK (cantidad_minima > 0),
  precio              numeric(14,2) NOT NULL CHECK (precio >= 0),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (producto_unidad_id, cantidad_minima)
);

-- Existencias por unidad (1:1). `actualizado_en` es la fecha que ve el comprador («inventario actualizado el...»).
CREATE TABLE inventarios (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_unidad_id uuid NOT NULL UNIQUE REFERENCES producto_unidades(id) ON DELETE CASCADE,
  cantidad           integer NOT NULL DEFAULT 0 CHECK (cantidad >= 0),
  -- Con cantidad <= umbral_bajo se considera «bajo inventario».
  umbral_bajo        integer NOT NULL DEFAULT 0 CHECK (umbral_bajo >= 0),
  actualizado_en     timestamptz NOT NULL DEFAULT now(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- 4. Pedidos, trazabilidad y pagos
-- =============================================================================

CREATE TABLE pedidos (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Código legible: ZA-2026-0007.
  codigo               text NOT NULL UNIQUE CHECK (codigo ~ '^ZA-[0-9]{4}-[0-9]{4,}$'),
  origen               text NOT NULL DEFAULT 'carrito' CHECK (origen IN ('carrito', 'cotizacion')),
  comprador_id         uuid NOT NULL REFERENCES usuarios(id),
  aliado_id            uuid NOT NULL REFERENCES aliados(id),
  estado               text NOT NULL DEFAULT 'creado' CHECK (estado IN (
                         'creado', 'aceptado', 'rechazado', 'confirmado', 'entregado', 'cancelado', 'devuelto', 'en_reclamacion')),
  subtotal             numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  costo_transporte     numeric(14,2) NOT NULL DEFAULT 0 CHECK (costo_transporte >= 0),
  total                numeric(14,2) NOT NULL CHECK (total >= 0),
  metodo_pago          text NOT NULL CHECK (metodo_pago IN ('transferencia', 'contraentrega', 'efectivo', 'acuerdo')),
  municipio_entrega_id uuid NOT NULL REFERENCES municipios(id),
  direccion_entrega    text NOT NULL DEFAULT '',
  notas                text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pedidos_total_coherente CHECK (total = subtotal + costo_transporte)
);
CREATE INDEX pedidos_comprador_idx ON pedidos (comprador_id, created_at DESC);
CREATE INDEX pedidos_aliado_estado_idx ON pedidos (aliado_id, estado);
CREATE INDEX pedidos_estado_idx ON pedidos (estado);
CREATE INDEX pedidos_created_idx ON pedidos (created_at DESC);

-- Ítems del pedido con «foto» del producto y del precio pactado al momento de comprar.
CREATE TABLE pedido_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id          uuid NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  posicion           smallint NOT NULL DEFAULT 0,
  producto_id        uuid NOT NULL REFERENCES productos(id),
  producto_unidad_id uuid NOT NULL REFERENCES producto_unidades(id),
  nombre_producto    text NOT NULL,
  nombre_unidad      text NOT NULL,
  cantidad           integer NOT NULL CHECK (cantidad > 0),
  -- Precio unitario pactado, con el descuento por volumen ya incluido.
  precio_unitario    numeric(14,2) NOT NULL CHECK (precio_unitario >= 0),
  subtotal           numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pedido_items_subtotal_coherente CHECK (subtotal = cantidad * precio_unitario)
);
CREATE INDEX pedido_items_pedido_idx ON pedido_items (pedido_id, posicion);
CREATE INDEX pedido_items_producto_idx ON pedido_items (producto_id);

-- Trazabilidad: un evento por cada cambio de estado. SOLO-INSERCIÓN (ver trigger más abajo).
CREATE TABLE pedido_eventos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- RESTRICT (no CASCADE): borrar un pedido con historia es un error, no una operación válida.
  pedido_id       uuid NOT NULL REFERENCES pedidos(id) ON DELETE RESTRICT,
  estado_anterior text CHECK (estado_anterior IN (
                    'creado', 'aceptado', 'rechazado', 'confirmado', 'entregado', 'cancelado', 'devuelto', 'en_reclamacion')),
  estado          text NOT NULL CHECK (estado IN (
                    'creado', 'aceptado', 'rechazado', 'confirmado', 'entregado', 'cancelado', 'devuelto', 'en_reclamacion')),
  actor_id        uuid REFERENCES usuarios(id),
  -- «Foto» del actor: el evento sigue siendo legible aunque el usuario cambie de nombre.
  actor_nombre    text NOT NULL,
  actor_rol       text NOT NULL CHECK (actor_rol IN ('comprador', 'vendedor', 'admin', 'transportador', 'profesional', 'sistema')),
  nota            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pedido_eventos_pedido_idx ON pedido_eventos (pedido_id, created_at);
CREATE INDEX pedido_eventos_created_idx ON pedido_eventos (created_at DESC);

-- Inmutabilidad: ni UPDATE ni DELETE ni TRUNCATE sobre pedido_eventos, venga de donde venga.
CREATE FUNCTION pedido_eventos_solo_insercion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'pedido_eventos es de solo inserción: % no está permitido (los eventos de trazabilidad son inmutables).', TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER pedido_eventos_inmutable_fila
  BEFORE UPDATE OR DELETE ON pedido_eventos
  FOR EACH ROW EXECUTE FUNCTION pedido_eventos_solo_insercion();

CREATE TRIGGER pedido_eventos_inmutable_truncate
  BEFORE TRUNCATE ON pedido_eventos
  FOR EACH STATEMENT EXECUTE FUNCTION pedido_eventos_solo_insercion();

COMMENT ON TABLE pedido_eventos IS
  'Trazabilidad del pedido. Solo-inserción: los triggers pedido_eventos_inmutable_* rechazan UPDATE, DELETE y TRUNCATE.';

CREATE TABLE pagos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id  uuid NOT NULL REFERENCES pedidos(id),
  metodo     text NOT NULL CHECK (metodo IN ('transferencia', 'contraentrega', 'efectivo', 'acuerdo')),
  valor      numeric(14,2) NOT NULL CHECK (valor >= 0),
  estado     text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'confirmado', 'rechazado')),
  -- Referencia de la transferencia o del acuerdo comercial.
  referencia text,
  fecha      timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pagos_pedido_idx ON pagos (pedido_id);

-- =============================================================================
-- 5. Comisiones y liquidaciones
-- =============================================================================

-- Reglas de comisión. Se aplica la más específica entre las activas: aliado -> categoría -> operación -> global.
CREATE TABLE comision_config (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alcance        text NOT NULL CHECK (alcance IN ('global', 'aliado', 'categoria', 'operacion')),
  aliado_id      uuid REFERENCES aliados(id) ON DELETE CASCADE,
  categoria_id   uuid REFERENCES categorias(id) ON DELETE CASCADE,
  tipo_operacion text CHECK (tipo_operacion IN ('carrito', 'cotizacion')),
  porcentaje     numeric(5,2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
  activo         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  -- Cada alcance usa exactamente la columna que le corresponde.
  CONSTRAINT comision_config_alcance_coherente CHECK (
    (alcance = 'global'    AND aliado_id IS NULL     AND categoria_id IS NULL     AND tipo_operacion IS NULL) OR
    (alcance = 'aliado'    AND aliado_id IS NOT NULL AND categoria_id IS NULL     AND tipo_operacion IS NULL) OR
    (alcance = 'categoria' AND aliado_id IS NULL     AND categoria_id IS NOT NULL AND tipo_operacion IS NULL) OR
    (alcance = 'operacion' AND aliado_id IS NULL     AND categoria_id IS NULL     AND tipo_operacion IS NOT NULL)
  )
);
-- A lo sumo una regla ACTIVA por alcance/objetivo (las inactivas se conservan como historial).
CREATE UNIQUE INDEX comision_config_global_uk    ON comision_config (alcance)        WHERE alcance = 'global'    AND activo;
CREATE UNIQUE INDEX comision_config_aliado_uk    ON comision_config (aliado_id)      WHERE alcance = 'aliado'    AND activo;
CREATE UNIQUE INDEX comision_config_categoria_uk ON comision_config (categoria_id)   WHERE alcance = 'categoria' AND activo;
CREATE UNIQUE INDEX comision_config_operacion_uk ON comision_config (tipo_operacion) WHERE alcance = 'operacion' AND activo;

CREATE TABLE liquidaciones (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aliado_id        uuid NOT NULL REFERENCES aliados(id),
  -- YYYY-MM
  periodo          char(7) NOT NULL CHECK (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  num_pedidos      integer NOT NULL DEFAULT 0 CHECK (num_pedidos >= 0),
  total_ventas     numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_ventas >= 0),
  total_comisiones numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_comisiones >= 0),
  neto_aliado      numeric(14,2) NOT NULL DEFAULT 0 CHECK (neto_aliado >= 0),
  estado           text NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'cerrada', 'pagada')),
  pagada_en        timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT liquidaciones_pagada_coherente CHECK ((estado = 'pagada') = (pagada_en IS NOT NULL))
);
-- Un aliado tiene una sola liquidación ABIERTA por periodo (puede haber una cerrada/pagada del mismo periodo).
CREATE UNIQUE INDEX liquidaciones_abierta_uk ON liquidaciones (aliado_id, periodo) WHERE estado = 'abierta';
CREATE INDEX liquidaciones_aliado_periodo_idx ON liquidaciones (aliado_id, periodo DESC);

-- Una comisión por pedido. El porcentaje queda «congelado» al crear el pedido.
CREATE TABLE comisiones (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id      uuid NOT NULL UNIQUE REFERENCES pedidos(id),
  aliado_id      uuid NOT NULL REFERENCES aliados(id),
  categoria_id   uuid NOT NULL REFERENCES categorias(id),
  -- Venta sobre la que se calcula (subtotal de productos, sin transporte).
  base           numeric(14,2) NOT NULL CHECK (base >= 0),
  porcentaje     numeric(5,2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
  valor          numeric(14,2) NOT NULL CHECK (valor >= 0),
  -- Lo que recibe el aliado (base - valor; 0 si se anula).
  neto_aliado    numeric(14,2) NOT NULL CHECK (neto_aliado >= 0),
  estado         text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'confirmada', 'ajustada', 'pagada', 'anulada')),
  liquidacion_id uuid REFERENCES liquidaciones(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comisiones_aliado_estado_idx ON comisiones (aliado_id, estado);
CREATE INDEX comisiones_liquidacion_idx ON comisiones (liquidacion_id);
CREATE INDEX comisiones_created_idx ON comisiones (created_at DESC);

-- =============================================================================
-- 6. Calificaciones
-- =============================================================================

CREATE TABLE calificaciones (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aliado_id    uuid NOT NULL REFERENCES aliados(id) ON DELETE CASCADE,
  producto_id  uuid REFERENCES productos(id) ON DELETE SET NULL,
  comprador_id uuid NOT NULL REFERENCES usuarios(id),
  puntaje      smallint NOT NULL CHECK (puntaje BETWEEN 1 AND 5),
  comentario   text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX calificaciones_aliado_idx ON calificaciones (aliado_id, created_at DESC);
CREATE INDEX calificaciones_producto_idx ON calificaciones (producto_id) WHERE producto_id IS NOT NULL;

-- =============================================================================
-- 7. Cotizaciones, favoritos y listas recurrentes
-- =============================================================================

CREATE TABLE cotizaciones (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo               text NOT NULL UNIQUE CHECK (codigo ~ '^CT-[0-9]{4}-[0-9]{4,}$'),
  comprador_id         uuid NOT NULL REFERENCES usuarios(id),
  aliado_id            uuid NOT NULL REFERENCES aliados(id),
  municipio_entrega_id uuid NOT NULL REFERENCES municipios(id),
  subtotal             numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  transporte_estimado  numeric(14,2) NOT NULL DEFAULT 0 CHECK (transporte_estimado >= 0),
  total_estimado       numeric(14,2) NOT NULL CHECK (total_estimado >= 0),
  estado               text NOT NULL DEFAULT 'enviada' CHECK (estado IN ('enviada', 'respondida', 'aceptada', 'vencida')),
  -- Al enviar una cotización se crea el pedido en «Creado» (origen cotizacion).
  pedido_id            uuid REFERENCES pedidos(id),
  notas                text,
  vigente_hasta        timestamptz NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cotizaciones_comprador_idx ON cotizaciones (comprador_id, created_at DESC);
CREATE INDEX cotizaciones_aliado_idx ON cotizaciones (aliado_id, created_at DESC);

CREATE TABLE cotizacion_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cotizacion_id      uuid NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
  posicion           smallint NOT NULL DEFAULT 0,
  producto_id        uuid NOT NULL REFERENCES productos(id),
  producto_unidad_id uuid NOT NULL REFERENCES producto_unidades(id),
  nombre_producto    text NOT NULL,
  nombre_unidad      text NOT NULL,
  cantidad           integer NOT NULL CHECK (cantidad > 0),
  precio_unitario    numeric(14,2) NOT NULL CHECK (precio_unitario >= 0),
  subtotal           numeric(14,2) NOT NULL CHECK (subtotal >= 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cotizacion_items_cotizacion_idx ON cotizacion_items (cotizacion_id, posicion);

CREATE TABLE favoritos (
  usuario_id  uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  producto_id uuid NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, producto_id)
);

CREATE TABLE listas_recurrentes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nombre     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX listas_recurrentes_usuario_idx ON listas_recurrentes (usuario_id);

CREATE TABLE lista_recurrente_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lista_id           uuid NOT NULL REFERENCES listas_recurrentes(id) ON DELETE CASCADE,
  posicion           smallint NOT NULL DEFAULT 0,
  producto_id        uuid NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  producto_unidad_id uuid NOT NULL REFERENCES producto_unidades(id) ON DELETE CASCADE,
  cantidad           integer NOT NULL CHECK (cantidad > 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lista_recurrente_items_lista_idx ON lista_recurrente_items (lista_id, posicion);

-- =============================================================================
-- 8. Etapas posteriores (SOLO DISEÑO: sin endpoints en la Etapa 1)
-- =============================================================================

-- Etapa 2 · Transporte
CREATE TABLE transportadores (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id        uuid NOT NULL UNIQUE REFERENCES usuarios(id),
  nombre_comercial  text NOT NULL,
  tipo_vehiculo     text NOT NULL,
  capacidad_kg      integer CHECK (capacidad_kg > 0),
  placa             text,
  municipio_base_id uuid NOT NULL REFERENCES municipios(id),
  activo            boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE viajes (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transportador_id     uuid NOT NULL REFERENCES transportadores(id),
  pedido_id            uuid REFERENCES pedidos(id),
  origen_municipio_id  uuid NOT NULL REFERENCES municipios(id),
  destino_municipio_id uuid NOT NULL REFERENCES municipios(id),
  fecha_salida         timestamptz,
  estado               text NOT NULL DEFAULT 'solicitado'
                       CHECK (estado IN ('solicitado', 'aceptado', 'en_ruta', 'entregado', 'cancelado')),
  costo                numeric(14,2) CHECK (costo >= 0),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX viajes_transportador_idx ON viajes (transportador_id, estado);

-- Etapa 2 · Profesionales del agro
CREATE TABLE profesionales (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id    uuid NOT NULL UNIQUE REFERENCES usuarios(id),
  especialidad  text NOT NULL,
  descripcion   text NOT NULL DEFAULT '',
  municipio_id  uuid NOT NULL REFERENCES municipios(id),
  verificado    boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE servicios (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profesional_id  uuid NOT NULL REFERENCES profesionales(id) ON DELETE CASCADE,
  nombre          text NOT NULL,
  descripcion     text NOT NULL DEFAULT '',
  modalidad       text NOT NULL DEFAULT 'presencial' CHECK (modalidad IN ('presencial', 'virtual')),
  precio          numeric(14,2) CHECK (precio >= 0),
  activo          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX servicios_profesional_idx ON servicios (profesional_id);

-- Etapa 3 · Agrogestión de avicultura de postura
CREATE TABLE lotes_avicolas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id     uuid NOT NULL REFERENCES usuarios(id),
  nombre         text NOT NULL,
  linea_genetica text,
  num_aves       integer NOT NULL CHECK (num_aves > 0),
  fecha_ingreso  date NOT NULL,
  fecha_salida   date,
  estado         text NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'cerrado')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lotes_avicolas_fechas_coherentes CHECK (fecha_salida IS NULL OR fecha_salida >= fecha_ingreso)
);
CREATE INDEX lotes_avicolas_usuario_idx ON lotes_avicolas (usuario_id, estado);

CREATE TABLE registros_diarios_postura (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lote_id             uuid NOT NULL REFERENCES lotes_avicolas(id) ON DELETE CASCADE,
  fecha               date NOT NULL,
  huevos_producidos   integer NOT NULL CHECK (huevos_producidos >= 0),
  huevos_rotos        integer NOT NULL DEFAULT 0 CHECK (huevos_rotos >= 0),
  aves_muertas        integer NOT NULL DEFAULT 0 CHECK (aves_muertas >= 0),
  consumo_alimento_kg numeric(10,2) NOT NULL DEFAULT 0 CHECK (consumo_alimento_kg >= 0),
  notas               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lote_id, fecha)
);

-- =============================================================================
-- 9. Triggers de updated_at (todas las tablas que lo tienen)
-- =============================================================================

DO $$
DECLARE
  tabla text;
BEGIN
  FOR tabla IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = current_schema() AND c.column_name = 'updated_at' AND t.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
      tabla || '_set_updated_at', tabla);
  END LOOP;
END;
$$;

-- =============================================================================
-- 10. Datos de referencia: roles y permisos
-- =============================================================================

INSERT INTO roles (codigo, nombre, descripcion) VALUES
  ('comprador',     'Comprador',     'Productor o comprador que busca, compara y pide productos.'),
  ('vendedor',      'Vendedor',      'Administra la tienda (aliado): productos, inventario, pedidos y comisiones.'),
  ('admin',         'Administrador', 'Equipo de Zu-Agroo: aprueba aliados, configura comisiones y audita operaciones.'),
  ('transportador', 'Transportador', 'Etapa 2 · Presta servicio de transporte de carga.'),
  ('profesional',   'Profesional',   'Etapa 2 · Veterinario, zootecnista, agrónomo u otro profesional del agro.');

INSERT INTO permisos (codigo, descripcion) VALUES
  ('catalogo.ver',           'Ver el catálogo público.'),
  ('pedidos.crear',          'Crear pedidos y cotizaciones.'),
  ('pedidos.ver_propios',    'Ver los pedidos propios.'),
  ('pedidos.ver_tienda',     'Ver los pedidos de la tienda.'),
  ('pedidos.ver_todos',      'Ver todos los pedidos.'),
  ('pedidos.cambiar_estado', 'Cambiar el estado de un pedido según la máquina de estados.'),
  ('productos.gestionar',    'Crear, editar y desactivar productos e inventario de la tienda.'),
  ('comisiones.ver_tienda',  'Ver comisiones y liquidaciones de la tienda.'),
  ('comisiones.ver_todas',   'Ver todas las comisiones y liquidaciones.'),
  ('comisiones.configurar',  'Configurar los porcentajes de comisión.'),
  ('aliados.aprobar',        'Aprobar o suspender aliados.'),
  ('usuarios.administrar',   'Administrar usuarios y roles.');

INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM (VALUES
  ('comprador', 'catalogo.ver'), ('comprador', 'pedidos.crear'), ('comprador', 'pedidos.ver_propios'),
  ('vendedor',  'catalogo.ver'), ('vendedor',  'pedidos.ver_tienda'), ('vendedor', 'pedidos.cambiar_estado'),
  ('vendedor',  'productos.gestionar'), ('vendedor', 'comisiones.ver_tienda'),
  ('admin',     'catalogo.ver'), ('admin', 'pedidos.ver_todos'), ('admin', 'pedidos.cambiar_estado'),
  ('admin',     'comisiones.ver_todas'), ('admin', 'comisiones.configurar'), ('admin', 'aliados.aprobar'),
  ('admin',     'usuarios.administrar'),
  ('transportador', 'catalogo.ver'), ('profesional', 'catalogo.ver')
) AS v(rol, permiso)
JOIN roles r ON r.codigo = v.rol
JOIN permisos p ON p.codigo = v.permiso;
