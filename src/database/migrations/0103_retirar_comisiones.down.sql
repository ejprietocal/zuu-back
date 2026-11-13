-- Reversión de la 0103: recrea las tablas de comisiones y liquidaciones VACÍAS (mismo DDL que la 0001), sus permisos y las
-- descripciones de rol. Los datos que tenían NO se recuperan. Existe para que la reversión encadenada siga funcionando
-- (la 0100.down hace TRUNCATE de estas tablas).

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
  CONSTRAINT comision_config_alcance_coherente CHECK (
    (alcance = 'global'    AND aliado_id IS NULL     AND categoria_id IS NULL     AND tipo_operacion IS NULL) OR
    (alcance = 'aliado'    AND aliado_id IS NOT NULL AND categoria_id IS NULL     AND tipo_operacion IS NULL) OR
    (alcance = 'categoria' AND aliado_id IS NULL     AND categoria_id IS NOT NULL AND tipo_operacion IS NULL) OR
    (alcance = 'operacion' AND aliado_id IS NULL     AND categoria_id IS NULL     AND tipo_operacion IS NOT NULL)
  )
);
CREATE UNIQUE INDEX comision_config_global_uk    ON comision_config (alcance)        WHERE alcance = 'global'    AND activo;
CREATE UNIQUE INDEX comision_config_aliado_uk    ON comision_config (aliado_id)      WHERE alcance = 'aliado'    AND activo;
CREATE UNIQUE INDEX comision_config_categoria_uk ON comision_config (categoria_id)   WHERE alcance = 'categoria' AND activo;
CREATE UNIQUE INDEX comision_config_operacion_uk ON comision_config (tipo_operacion) WHERE alcance = 'operacion' AND activo;

CREATE TABLE liquidaciones (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aliado_id        uuid NOT NULL REFERENCES aliados(id),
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
CREATE UNIQUE INDEX liquidaciones_abierta_uk ON liquidaciones (aliado_id, periodo) WHERE estado = 'abierta';
CREATE INDEX liquidaciones_aliado_periodo_idx ON liquidaciones (aliado_id, periodo DESC);

CREATE TABLE comisiones (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id      uuid NOT NULL UNIQUE REFERENCES pedidos(id),
  aliado_id      uuid NOT NULL REFERENCES aliados(id),
  categoria_id   uuid NOT NULL REFERENCES categorias(id),
  base           numeric(14,2) NOT NULL CHECK (base >= 0),
  porcentaje     numeric(5,2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
  valor          numeric(14,2) NOT NULL CHECK (valor >= 0),
  neto_aliado    numeric(14,2) NOT NULL CHECK (neto_aliado >= 0),
  estado         text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'confirmada', 'ajustada', 'pagada', 'anulada')),
  liquidacion_id uuid REFERENCES liquidaciones(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comisiones_aliado_estado_idx ON comisiones (aliado_id, estado);
CREATE INDEX comisiones_liquidacion_idx ON comisiones (liquidacion_id);
CREATE INDEX comisiones_created_idx ON comisiones (created_at DESC);

CREATE TRIGGER comision_config_set_updated_at BEFORE UPDATE ON comision_config FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER liquidaciones_set_updated_at   BEFORE UPDATE ON liquidaciones   FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER comisiones_set_updated_at      BEFORE UPDATE ON comisiones      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO permisos (codigo, descripcion) VALUES
  ('comisiones.ver_tienda',  'Ver comisiones y liquidaciones de la tienda.'),
  ('comisiones.ver_todas',   'Ver todas las comisiones y liquidaciones.'),
  ('comisiones.configurar',  'Configurar los porcentajes de comisión.')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM (VALUES
  ('vendedor', 'comisiones.ver_tienda'),
  ('admin',    'comisiones.ver_todas'),
  ('admin',    'comisiones.configurar')
) AS v(rol, permiso)
JOIN roles r ON r.codigo = v.rol
JOIN permisos p ON p.codigo = v.permiso
ON CONFLICT DO NOTHING;

UPDATE roles
SET descripcion = 'Administra la tienda (aliado): productos, inventario, pedidos y comisiones.'
WHERE codigo = 'vendedor' AND descripcion = 'Administra la tienda (aliado): productos, inventario y pedidos.';

UPDATE roles
SET descripcion = 'Equipo de Zu-Agroo: aprueba aliados, configura comisiones y audita operaciones.'
WHERE codigo = 'admin' AND descripcion = 'Equipo de Zu-Agroo: aprueba aliados y audita operaciones.';
