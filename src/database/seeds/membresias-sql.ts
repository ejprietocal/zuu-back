/**
 * Genera el SQL de la migración `0104_membresias_datos_demo` a partir del dataset canónico de Membresías
 * (`seeds/data/membresias.json`, copia idéntica del que usa el mock del front). Funciones puras y determinísticas: el mismo
 * JSON da el mismo archivo, byte a byte (`datos-membresias.spec.ts` lo comprueba). La CLI que escribe los archivos es
 * `cli/generar-sql-membresias.ts` (`npm run db:sql-membresias`).
 *
 * Qué NO hace: no crea usuarios ni tiendas (usa los ids reales de la base de demostración, de las migraciones 0100, 0101 y 0102)
 * ni toca `membresia_config` (la 0005 ya la deja en sus valores iniciales y el admin la gobierna). Las fechas relativas del
 * dataset se resuelven al aplicar la migración con `now()` y el día de America/Bogota, así que el SQL no cambia aunque pase el
 * tiempo. Es robusta con lo que ya exista: el plan se busca por `codigo` (no por id), las filas cuyo usuario no exista se
 * omiten y los conflictos (un usuario que ya tiene una membresía activa o solicitada) se ignoran.
 */

export interface PlanDemo {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string;
  precioMensual: number;
  roles: string[];
  prioridad: number;
  destacado: boolean;
  limitePublicaciones: number | null;
  limiteFotos: number | null;
  permiteVideo: boolean;
  activo: boolean;
  orden: number;
}

export interface PagoDemo {
  id: string;
  meses: number;
  monto: number;
  metodo: string;
  referencia: string;
  /** Días hacia atrás desde hoy. */
  pagadoHaceDias: number;
  /** Días desde hoy (negativo = pasado). */
  periodoDesdeEnDias: number;
  periodoHastaEnDias: number;
}

export interface MembresiaDemo {
  clave: string;
  id: string;
  usuarioId: string;
  email: string;
  rol: string;
  /** Código del plan. */
  plan: string;
  estado: string;
  mensajeSolicitud: string;
  precioMensual: number | null;
  solicitadaHaceDias: number;
  inicioHaceDias: number | null;
  /** Último día vigente, en días desde hoy (negativo = ya venció). */
  venceEnDias: number | null;
  aprobadaHaceDias: number | null;
  motivo: string | null;
  notaAdmin: string;
  pagos: PagoDemo[];
}

export interface DatosMembresias {
  config: { precioMinimo: number; precioMaximo: number; exigirMembresia: boolean };
  planes: PlanDemo[];
  membresias: MembresiaDemo[];
  /** Correo del administrador que figura como quien registró los pagos. */
  administrador?: string;
}

// ───────────── literales SQL ─────────────

const q = (valor: string | null): string => (valor === null ? 'NULL::text' : `'${valor.replaceAll("'", "''")}'`);
const entero = (valor: number | null): string => (valor === null ? 'NULL::integer' : `${valor}::integer`);
const dinero = (valor: number | null): string => (valor === null ? 'NULL::numeric' : `${valor}::numeric`);
const b = (valor: boolean): string => (valor ? 'true' : 'false');
const uuid = (valor: string): string => `'${valor}'::uuid`;
const lista = (valores: readonly string[]): string => `ARRAY[${valores.map((v) => q(v)).join(', ')}]::text[]`;
const filas = (items: readonly string[]): string => items.map((f) => `  (${f})`).join(',\n');

/** Día de hoy en Colombia (las sesiones del back ya hablan en esa zona, pero no se depende de ello). */
const HOY = `((now() AT TIME ZONE 'America/Bogota')::date)`;

const ADMIN_POR_DEFECTO = 'admin@demo.zuagroo.test';

const ENCABEZADO = (resumen: string): string => `-- =============================================================================
-- Zu-Agroo · Migración 0104 · Datos de demostración de Membresías
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-membresias»
-- (src/database/seeds/membresias-sql.ts) a partir de src/database/seeds/data/membresias.json, el dataset canónico que el mock
-- del front usa con una copia idéntica. Mismo JSON = mismo archivo, byte a byte.
--
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\\./) la omite con
-- INCLUIR_DATOS_DEMO=false, igual que la 0100, la 0101 y la 0102. Corre DESPUÉS de ellas: necesita los usuarios de sus tiendas,
-- anfitriones, profesionales y transportadores.
--
${resumen}
--
-- Todo es ficticio. Las fechas son relativas al momento de aplicarla (now() y el día de America/Bogota): una membresía
-- «vigente por 40 días» lo es desde el día en que se migra. Es robusta con lo que ya exista: el plan se busca por código,
-- se omiten las filas cuyo usuario no exista y se ignoran los conflictos (p. ej. un usuario que ya tiene una membresía
-- activa). No toca la configuración (\`membresia_config\`).
-- =============================================================================
`;

/** `up` y `down` de la migración 0104. */
export function construirSqlMembresias(d: DatosMembresias): { up: string; down: string } {
  const admin = d.administrador ?? ADMIN_POR_DEFECTO;
  const cuenta = (estado: string): number => d.membresias.filter((m) => m.estado === estado).length;
  const vencidas = d.membresias.filter((m) => m.estado === 'activa' && (m.venceEnDias ?? 0) < 0).length;
  const pagos = d.membresias.flatMap((m) => m.pagos.map((p) => ({ ...p, membresiaId: m.id })));

  const resumen = [
    '-- Contenido',
    `--   * ${d.planes.length} planes (${d.planes.filter((p) => !p.activo).length} inactivo${d.planes.filter((p) => !p.activo).length === 1 ? '' : 's'}).`,
    `--   * ${d.membresias.length} membresías: ${cuenta('activa') - vencidas} vigentes, ${vencidas} vencidas, ${cuenta('solicitada')} solicitadas, ${cuenta('rechazada')} rechazada${cuenta('rechazada') === 1 ? '' : 's'} y ${cuenta('cancelada')} cancelada${cuenta('cancelada') === 1 ? '' : 's'}.`,
    `--   * ${pagos.length} pagos registrados (transferencia, Nequi, Daviplata, efectivo y cortesía) en los últimos meses.`,
  ].join('\n');

  const planes = filas(
    d.planes.map((p) =>
      [
        uuid(p.id),
        q(p.codigo),
        q(p.nombre),
        q(p.descripcion),
        dinero(p.precioMensual),
        lista(p.roles),
        String(p.prioridad),
        b(p.destacado),
        entero(p.limitePublicaciones),
        entero(p.limiteFotos),
        b(p.permiteVideo),
        b(p.activo),
        String(p.orden),
      ].join(', '),
    ),
  );

  const membresias = filas(
    d.membresias.map((m) =>
      [
        uuid(m.id),
        uuid(m.usuarioId),
        q(m.plan),
        q(m.estado),
        q(m.mensajeSolicitud),
        dinero(m.precioMensual),
        entero(m.solicitadaHaceDias),
        entero(m.inicioHaceDias),
        entero(m.venceEnDias),
        entero(m.aprobadaHaceDias),
        q(m.motivo),
        q(m.notaAdmin),
      ].join(', '),
    ),
  );

  const filasPagos = filas(
    pagos.map((p) =>
      [
        uuid(p.id),
        uuid(p.membresiaId),
        dinero(p.monto),
        entero(p.meses),
        q(p.metodo),
        q(p.referencia),
        entero(p.pagadoHaceDias),
        entero(p.periodoDesdeEnDias),
        entero(p.periodoHastaEnDias),
      ].join(', '),
    ),
  );

  const up = `${ENCABEZADO(resumen)}
-- -----------------------------------------------------------------------------
-- 1. Planes (niveles de membresía)
-- -----------------------------------------------------------------------------

INSERT INTO membresia_planes (id, codigo, nombre, descripcion, precio_mensual, roles, prioridad, destacado, limite_publicaciones, limite_fotos, permite_video, activo, orden) VALUES
${planes}
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Membresías y solicitudes
-- -----------------------------------------------------------------------------
-- «vencida» no se guarda: es una \`activa\` con vence_en anterior a hoy.

INSERT INTO membresias (id, usuario_id, plan_id, estado, mensaje_solicitud, precio_mensual, solicitada_en, inicio_en, vence_en, aprobada_en, motivo, nota_admin)
SELECT v.id, v.usuario_id, p.id, v.estado, v.mensaje, v.precio,
       now() - make_interval(days => v.solicitada_dias),
       ${HOY} - v.inicio_dias,
       ${HOY} + v.vence_dias,
       now() - make_interval(days => v.aprobada_dias),
       v.motivo, v.nota
  FROM (VALUES
${membresias}
  ) AS v(id, usuario_id, plan, estado, mensaje, precio, solicitada_dias, inicio_dias, vence_dias, aprobada_dias, motivo, nota)
  JOIN usuarios u ON u.id = v.usuario_id
  JOIN membresia_planes p ON p.codigo = v.plan
 WHERE true
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Pagos registrados por el administrador de demostración
-- -----------------------------------------------------------------------------

INSERT INTO membresia_pagos (id, membresia_id, monto, meses, metodo, referencia, pagado_en, periodo_desde, periodo_hasta, registrado_por, created_at)
SELECT v.id, v.membresia_id, v.monto, v.meses, v.metodo, v.referencia,
       ${HOY} - v.pagado_dias,
       ${HOY} + v.desde_dias,
       ${HOY} + v.hasta_dias,
       (SELECT id FROM usuarios WHERE email = ${q(admin)}),
       ((${HOY} - v.pagado_dias)::timestamp + interval '10 hours') AT TIME ZONE 'America/Bogota'
  FROM (VALUES
${filasPagos}
  ) AS v(id, membresia_id, monto, meses, metodo, referencia, pagado_dias, desde_dias, hasta_dias)
  JOIN membresias m ON m.id = v.membresia_id
 WHERE true
ON CONFLICT DO NOTHING;
`;

  const ids = (items: readonly { id: string }[]): string => items.map((i) => `  '${i.id}'`).join(',\n');
  const down = `-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0104 · Datos de demostración de Membresías
-- =============================================================================
-- ARCHIVO GENERADO por «npm run db:sql-membresias». Borra SOLO lo que insertó la 0104, por id: las ${d.membresias.length} membresías de
-- demostración (con sus pagos, por ON DELETE CASCADE) y los planes de demostración que ya no tengan ninguna membresía. Las
-- membresías y los planes que el administrador haya creado después no se tocan.
-- =============================================================================

DELETE FROM membresias WHERE id IN (
${ids(d.membresias)}
);

DELETE FROM membresia_planes p
 WHERE p.id IN (
${ids(d.planes)}
 )
   AND NOT EXISTS (SELECT 1 FROM membresias m WHERE m.plan_id = p.id);
`;

  return { up, down };
}
