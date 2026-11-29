/**
 * Manejo de las bases de datos desechables del generador (`zuagroo_datos_tmp`) y de la verificación
 * (`zuagroo_datos_check`). Por seguridad solo se permite crear y borrar esas dos: jamás `zuagroo`, `zuagroo_a1`, etc.
 */
import type { Pool } from 'pg';
import type { Entorno } from '../../config/entorno.js';
import { esMigracionDeDatosDeReferencia } from '../migrador.js';
import { crearPool } from '../pool.js';

export const BASE_TEMPORAL = 'zuagroo_datos_tmp';
export const BASE_VERIFICACION = 'zuagroo_datos_check';
const PERMITIDAS: ReadonlySet<string> = new Set([BASE_TEMPORAL, BASE_VERIFICACION]);

/** Migración(es) de datos de demostración: el esquema se aplica SIN ellas. */
export const esMigracionDatosDemo = (archivo: string): boolean => /_datos_demo\./.test(archivo);

/**
 * El generador es histórico (escribe comisiones y liquidaciones, que la migración `0103_retirar_comisiones` borra) y la
 * `0100` que produjo está congelada. Por eso, al preparar el esquema, el generador y su verificación omiten la `0103`
 * además de las migraciones de datos: así siguen trabajando con las tablas que la `0100` necesita.
 */
export const esRetiroDeComisiones = (archivo: string): boolean => archivo.startsWith('0103_retirar_comisiones.');

/**
 * Migraciones que NO se aplican al esquema temporal del generador y de su verificación. La `0009_datos_referencia` tampoco:
 * copia de la `0100` la geografía y las categorías, que el generador produce por su cuenta.
 */
export const excluirDelEsquemaDeDemo = (archivo: string): boolean =>
  esMigracionDatosDemo(archivo) || esRetiroDeComisiones(archivo) || esMigracionDeDatosDeReferencia(archivo);

/** Tablas de referencia que crea el esquema (migración 0001): no forman parte de los datos de negocio. */
export const TABLAS_REFERENCIA: readonly string[] = ['roles', 'permisos', 'roles_permisos', 'schema_migrations'];

function asegurarPermitida(nombre: string): void {
  if (!PERMITIDAS.has(nombre)) {
    throw new Error(`Por seguridad solo se pueden crear o borrar ${[...PERMITIDAS].join(' y ')}; no «${nombre}».`);
  }
}

export const conexionA = (entorno: Entorno, nombre: string): Pool => crearPool({ ...entorno, DB_NAME: nombre });

/** Borra (si existe) y crea la base `nombre`, vacía y con zona horaria de Colombia. */
export async function recrearBase(entorno: Entorno, nombre: string): Promise<void> {
  asegurarPermitida(nombre);
  const admin = conexionA(entorno, 'postgres');
  try {
    await borrarSiExiste(admin, nombre);
    await admin.query(`CREATE DATABASE ${nombre} TEMPLATE template0`);
    await admin.query(`ALTER DATABASE ${nombre} SET timezone = 'America/Bogota'`);
  } finally {
    await admin.end();
  }
}

export async function eliminarBase(entorno: Entorno, nombre: string): Promise<void> {
  asegurarPermitida(nombre);
  const admin = conexionA(entorno, 'postgres');
  try {
    await borrarSiExiste(admin, nombre);
  } finally {
    await admin.end();
  }
}

async function borrarSiExiste(admin: Pool, nombre: string): Promise<void> {
  await admin.query(
    'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
    [nombre],
  );
  await admin.query(`DROP DATABASE IF EXISTS ${nombre}`);
}

/** Tablas de datos de negocio del esquema actual (todas menos las de referencia), en orden alfabético. */
export async function tablasDeNegocio(pool: Pool): Promise<string[]> {
  const { rows } = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT (tablename = ANY($1::text[])) ORDER BY tablename`,
    [TABLAS_REFERENCIA],
  );
  return rows.map((r) => r.tablename);
}

/** Tipo SQL (`format_type`) de cada columna de `tabla`. */
export async function tiposDeColumnas(pool: Pool, tabla: string): Promise<Record<string, string>> {
  const { rows } = await pool.query<{ columna: string; tipo: string }>(
    `SELECT a.attname AS columna, format_type(a.atttypid, a.atttypmod) AS tipo
       FROM pg_attribute a WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped`,
    [`public.${tabla}`],
  );
  return Object.fromEntries(rows.map((r) => [r.columna, r.tipo]));
}

/** Orden de lectura de los conteos en la cabecera y en la consola (las que no estén aquí van al final, alfabéticas). */
const ORDEN_PRESENTACION = [
  'departamentos',
  'municipios',
  'categorias',
  'usuarios',
  'usuarios_roles',
  'aliados',
  'aliado_categorias',
  'aliado_cobertura',
  'productos',
  'producto_unidades',
  'producto_precios_volumen',
  'inventarios',
  'comision_config',
  'pedidos',
  'pedido_items',
  'pedido_eventos',
  'pagos',
  'liquidaciones',
  'comisiones',
  'calificaciones',
  'cotizaciones',
  'cotizacion_items',
  'favoritos',
  'listas_recurrentes',
  'lista_recurrente_items',
  'transportadores',
  'profesionales',
  'servicios',
];

export async function contarTablas(pool: Pool, tablas: readonly string[]): Promise<{ tabla: string; filas: number }[]> {
  const ordenadas = [...tablas].sort((a, b) => {
    const ia = ORDEN_PRESENTACION.indexOf(a);
    const ib = ORDEN_PRESENTACION.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b);
  });
  const salida: { tabla: string; filas: number }[] = [];
  for (const tabla of ordenadas) {
    const { rows } = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${tabla}`);
    salida.push({ tabla, filas: rows[0]?.n ?? 0 });
  }
  return salida;
}

/**
 * Deja la base temporal lista para que el volcado sea reproducible:
 *  - `created_at`/`updated_at` con un valor por defecto FIJO (si no, saldría `now()` en las tablas cuyo seed no lo fija);
 *  - ids determinísticos (derivados de la clave natural) en las tablas cuyo seed los deja a `gen_random_uuid()`.
 */
export const SQL_PREPARAR_TEMPORAL = `
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND column_name IN ('created_at', 'updated_at') AND table_name <> 'schema_migrations'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I SET DEFAULT %L::timestamptz', r.table_name, r.column_name, '2026-01-20 09:00:00-05');
  END LOOP;
END $$;

CREATE FUNCTION public.tmp_id_determinista() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  clave text := TG_TABLE_NAME;
  i int;
BEGIN
  FOR i IN 0 .. TG_NARGS - 1 LOOP
    clave := clave || ':' || (to_jsonb(NEW) ->> TG_ARGV[i]);
  END LOOP;
  NEW.id := md5(clave)::uuid;
  RETURN NEW;
END $$;

CREATE TRIGGER tmp_id_determinista BEFORE INSERT ON public.aliado_cobertura
  FOR EACH ROW EXECUTE FUNCTION public.tmp_id_determinista('aliado_id', 'municipio_id');
CREATE TRIGGER tmp_id_determinista BEFORE INSERT ON public.inventarios
  FOR EACH ROW EXECUTE FUNCTION public.tmp_id_determinista('producto_unidad_id');
CREATE TRIGGER tmp_id_determinista BEFORE INSERT ON public.cotizacion_items
  FOR EACH ROW EXECUTE FUNCTION public.tmp_id_determinista('cotizacion_id', 'posicion');
CREATE TRIGGER tmp_id_determinista BEFORE INSERT ON public.lista_recurrente_items
  FOR EACH ROW EXECUTE FUNCTION public.tmp_id_determinista('lista_id', 'posicion');
`;

/**
 * Fechas de alta coherentes en las tablas cuyo seed no las fija: se derivan del usuario o del aliado dueño.
 * Se desactivan los triggers de usuario un instante (si no, `set_updated_at` escribiría `now()`).
 */
export const SQL_PULIR_FECHAS = `
ALTER TABLE public.aliado_cobertura DISABLE TRIGGER USER;
ALTER TABLE public.listas_recurrentes DISABLE TRIGGER USER;
ALTER TABLE public.lista_recurrente_items DISABLE TRIGGER USER;

UPDATE public.aliado_categorias ac SET created_at = a.created_at FROM public.aliados a WHERE a.id = ac.aliado_id;
UPDATE public.aliado_cobertura c SET created_at = a.created_at, updated_at = a.created_at FROM public.aliados a WHERE a.id = c.aliado_id;
UPDATE public.usuarios_roles ur SET created_at = u.created_at FROM public.usuarios u WHERE u.id = ur.usuario_id;
UPDATE public.favoritos f
   SET created_at = u.created_at + interval '1 day' + (abs(hashtext(f.producto_id::text)) % 120) * interval '1 hour'
  FROM public.usuarios u WHERE u.id = f.usuario_id;
UPDATE public.listas_recurrentes l
   SET created_at = u.created_at + interval '4 days', updated_at = u.created_at + interval '4 days'
  FROM public.usuarios u WHERE u.id = l.usuario_id;
UPDATE public.lista_recurrente_items i
   SET created_at = l.created_at, updated_at = l.created_at
  FROM public.listas_recurrentes l WHERE l.id = i.lista_id;

ALTER TABLE public.aliado_cobertura ENABLE TRIGGER USER;
ALTER TABLE public.listas_recurrentes ENABLE TRIGGER USER;
ALTER TABLE public.lista_recurrente_items ENABLE TRIGGER USER;
`;
