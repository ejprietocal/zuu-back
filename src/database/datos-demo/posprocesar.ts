/**
 * Post-proceso del volcado de `pg_dump --data-only --column-inserts` para convertirlo en una migración:
 *  - quita lo que ensuciaría la conexión del migrador (`SET …`, `set_config('search_path', '')`, metacomandos de psql);
 *  - sustituye los UUID de los roles (aleatorios en cada base) por una subconsulta a `roles.codigo`;
 *  - añade la cabecera (qué contiene, advertencias, conteos) y el cierre idempotente.
 * Funciones puras: se prueban sin base de datos.
 */

export interface Conteo {
  tabla: string;
  filas: number;
}

const RE_UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** Líneas del volcado que nunca deben llegar a la migración. */
const LINEA_PROHIBIDA = [
  /^SET\s/i,
  /^SELECT\s+pg_catalog\.set_config\(/i,
  /^\\(un)?restrict(\s|$)/,
  /^-- Dumped (from|by) /,
  /^-- PostgreSQL database dump/,
];

export function limpiarVolcado(volcado: string): string {
  const lineas = volcado.replace(/\r\n/g, '\n').split('\n');
  const limpias: string[] = [];
  for (const linea of lineas) {
    if (LINEA_PROHIBIDA.some((re) => re.test(linea))) continue;
    // Colapsa líneas en blanco consecutivas.
    if (linea.trim() === '' && (limpias.length === 0 || limpias[limpias.length - 1]?.trim() === '')) continue;
    limpias.push(linea);
  }
  const texto = limpias
    .join('\n')
    // Dos «--» seguidos son lo que queda de los marcos del encabezado y del cierre que se quitaron.
    .replace(/^--\n--\n/gm, '')
    // Secciones de tablas vacías: solo traen el comentario, sin ningún INSERT.
    .replace(
      /--\n-- Data for Name: \w+; Type: TABLE DATA; Schema: public; Owner: -\n--\n\n?(?=--\n-- Data for Name:|\s*$)/g,
      '',
    );
  return `${texto.trim()}\n`;
}

/**
 * En `usuarios_roles` el `rol_id` es el UUID aleatorio de la base temporal: se cambia por
 * `(SELECT id FROM public.roles WHERE codigo = '…')`, que resuelve el rol real de la base destino.
 */
export function resolverRolesPorCodigo(sql: string, rolesPorId: ReadonlyMap<string, string>): string {
  const re = /(INSERT INTO public\.usuarios_roles \(([^)]*)\) VALUES\n)([\s\S]*?)( ON CONFLICT DO NOTHING;)/g;
  return sql.replace(re, (_todo, inicio: string, columnas: string, filas: string, fin: string) => {
    const nombres = columnas.split(',').map((c) => c.trim());
    const posicion = nombres.indexOf('rol_id');
    if (posicion < 0) throw new Error('usuarios_roles no tiene la columna rol_id.');
    const reemplazadas = filas.replace(new RegExp(`\\('(${RE_UUID})'(?:, '[^']*'|, NULL)*\\)`, 'g'), (fila: string) => {
      const valores = fila.slice(1, -1).split(', ');
      const actual = valores[posicion]?.replace(/^'|'$/g, '') ?? '';
      const codigo = rolesPorId.get(actual);
      if (!codigo) throw new Error(`Rol desconocido en usuarios_roles: ${actual}`);
      valores[posicion] = `(SELECT id FROM public.roles WHERE codigo = '${codigo}')`;
      return `(${valores.join(', ')})`;
    });
    return `${inicio}${reemplazadas}${fin}`;
  });
}

/** Tabla sin clave única propia (su `id` es sintético): se identifica por estas columnas. */
export interface ClaveNatural {
  tabla: string;
  columnas: readonly string[];
  /** Tipo de cada columna del INSERT (`format_type`), para castear los valores del VALUES. */
  tipos: Readonly<Record<string, string>>;
}

/** Tablas hijas cuya fila se reconoce por (padre, posición): el seed-runner les pone ids aleatorios. */
export const CLAVES_NATURALES: readonly { tabla: string; columnas: readonly string[] }[] = [
  { tabla: 'cotizacion_items', columnas: ['cotizacion_id', 'posicion'] },
  { tabla: 'lista_recurrente_items', columnas: ['lista_id', 'posicion'] },
];

/**
 * `ON CONFLICT DO NOTHING` solo ve choques de clave única. En `cotizacion_items` y `lista_recurrente_items` no hay otra
 * que el `id`, y si el juego base ya se había sembrado con `npm run seed` esas filas existen con otro `id`: se duplicarían.
 * Se reescriben como `INSERT … SELECT … WHERE NOT EXISTS (misma clave natural)`, igual de idempotentes en ese escenario.
 */
export function idempotentePorClaveNatural(sql: string, claves: readonly ClaveNatural[]): string {
  let salida = sql;
  for (const { tabla, columnas: clave, tipos } of claves) {
    const re = new RegExp(
      `INSERT INTO public\\.${tabla} \\(([^)]*)\\) VALUES\\n([\\s\\S]*?) ON CONFLICT DO NOTHING;`,
      'g',
    );
    salida = salida.replace(re, (_todo, lista: string, filas: string) => {
      const columnas = lista.split(',').map((c) => c.trim());
      const tipo = (c: string): string => {
        const t = tipos[c];
        if (!t) throw new Error(`Sin tipo para ${tabla}.${c}.`);
        return t;
      };
      const seleccion = columnas.map((c) => `v.${c}::${tipo(c)}`).join(', ');
      const existe = clave.map((c) => `x.${c} = v.${c}::${tipo(c)}`).join(' AND ');
      return (
        `INSERT INTO public.${tabla} (${columnas.join(', ')})\n` +
        `SELECT ${seleccion}\n  FROM (VALUES\n${filas}\n  ) AS v(${columnas.join(', ')})\n` +
        ` WHERE NOT EXISTS (SELECT 1 FROM public.${tabla} x WHERE ${existe}) ON CONFLICT DO NOTHING;`
      );
    });
  }
  return salida;
}

/** Comprueba que el cuerpo es seguro para el migrador y para `psql -f`; lanza si algo se coló. */
export function validarCuerpo(sql: string): { insertarSentencias: number } {
  for (const linea of sql.split('\n')) {
    if (LINEA_PROHIBIDA.slice(0, 3).some((re) => re.test(linea)))
      throw new Error(`Línea no permitida en la migración: ${linea.slice(0, 80)}`);
  }
  const inserts = (sql.match(/^INSERT INTO /gm) ?? []).length;
  const idempotentes = (sql.match(/ ON CONFLICT DO NOTHING;$/gm) ?? []).length;
  if (inserts !== idempotentes)
    throw new Error(`Hay ${inserts} INSERT pero solo ${idempotentes} con ON CONFLICT DO NOTHING.`);
  if (/\b(BEGIN|COMMIT|ROLLBACK)\s*;/i.test(sql))
    throw new Error('La migración no debe abrir ni cerrar transacciones: las maneja el migrador.');
  return { insertarSentencias: inserts };
}

export interface DatosCabecera {
  conteos: readonly Conteo[];
  semilla: number;
  aprobados: number;
  pendientes: number;
  suspendidos: number;
  esquema: string;
}

/** Bloque de comentarios con lo que contiene la migración y sus advertencias. */
export function construirCabecera(d: DatosCabecera): string {
  const ancho = Math.max(...d.conteos.map((c) => c.tabla.length));
  const filas = d.conteos.map((c) => `--   ${c.tabla.padEnd(ancho)}  ${String(c.filas).padStart(6)}`).join('\n');
  return `-- =============================================================================
-- Zu-Agroo · Migración 0100 · Datos de demostración (juego grande)
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-demo»
-- (src/database/cli/generar-sql-demo.ts) a partir del generador determinístico de
-- src/database/datos-demo (semilla ${d.semilla}). Mismo código + mismo esquema = mismo archivo, byte a byte.
--
-- Qué contiene (TODO es ficticio: empresas, personas, teléfonos 555 y correos @…demo.zuagroo.test)
--   * El juego base intacto (mismos UUID, correos y contraseñas que seeds/data) MÁS datos nuevos con UUID determinísticos.
--   * Geografía real: departamentos y municipios con código DANE y coordenadas aproximadas.
--   * ${d.aprobados} proveedores aprobados (los 6 del juego base + nuevos), ${d.pendientes} pendientes y ${d.suspendidos} suspendidos, con usuario vendedor,
--     horario, métodos de pago, categorías, cobertura (costo y días por distancia) y logo como data URI SVG.
--   * Catálogo comparable (grupos de comparación con 2–6 proveedores), precios por volumen e inventario.
--   * Compradores, transportadores y profesionales; pedidos en todos los estados con eventos, pagos, comisiones y
--     liquidaciones mensuales; cotizaciones, calificaciones (con promedios recalculados), favoritos y listas recurrentes.
--   * Contraseña de TODOS los usuarios: demo1234 (hash bcrypt, el mismo para todos).
--
-- Filas por tabla (esquema ${d.esquema}):
${filas}
--
-- Advertencias
--   * SOLO para desarrollo, demostraciones y pruebas. No la apliques en producción.
--   * Idempotente: cada INSERT lleva ON CONFLICT DO NOTHING, así que volver a aplicarla no duplica ni pisa nada
--     (cotizacion_items y lista_recurrente_items, que no tienen otra clave única, comprueban su clave natural).
--     Si el juego base ya estaba sembrado con «npm run seed», conserva esas filas; solo se reconcilian los promedios.
--   * Se aplica dentro de la transacción del migrador (no abre ni cierra transacciones) y también con
--     «psql -v ON_ERROR_STOP=1 -1 -f 0100_datos_demo.up.sql».
--   * Las columnas de cada INSERT son las del esquema al generarla: si una migración posterior agrega columnas que
--     deban llevar datos, vuelve a generarla.
--   * Los roles NO se insertan: salen de la migración 0001; usuarios_roles los resuelve por código.
--   * La reversión (0100_datos_demo.down.sql) borra TODOS los datos de negocio, no solo los de esta migración.
-- =============================================================================
`;
}

/** Cierre: reconcilia los promedios denormalizados (no-op en una base recién migrada). */
export const CIERRE_RECONCILIACION = `
-- =============================================================================
-- Reconciliación de promedios (idempotente)
-- Los INSERT anteriores ya traen calificacion/num_calificaciones coherentes. Estas sentencias solo corrigen una base
-- donde el juego base se hubiera sembrado antes (sus promedios no incluyen las reseñas nuevas). Si ya cuadran, no tocan nada.
-- =============================================================================
UPDATE public.aliados a
   SET calificacion = c.promedio, num_calificaciones = c.n
  FROM (SELECT aliado_id, round(avg(puntaje)::numeric, 1) AS promedio, count(*)::int AS n
          FROM public.calificaciones GROUP BY aliado_id) c
 WHERE a.id = c.aliado_id AND (a.calificacion, a.num_calificaciones) IS DISTINCT FROM (c.promedio, c.n);

UPDATE public.productos p
   SET calificacion = c.promedio, num_calificaciones = c.n
  FROM (SELECT producto_id, round(avg(puntaje)::numeric, 1) AS promedio, count(*)::int AS n
          FROM public.calificaciones WHERE producto_id IS NOT NULL GROUP BY producto_id) c
 WHERE p.id = c.producto_id AND (p.calificacion, p.num_calificaciones) IS DISTINCT FROM (c.promedio, c.n);
`;

/** Reversión: vacía los datos de negocio con el trigger de solo-inserción de pedido_eventos desactivado un instante. */
export function construirDown(tablas: readonly string[]): string {
  const lista = tablas.map((t) => `  public.${t}`).join(',\n');
  return `-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0100 · Datos de demostración
-- =============================================================================
-- ¡¡¡ADVERTENCIA!!! Este script BORRA TODOS los datos de negocio de la base (usuarios, tiendas, productos, pedidos,
-- comisiones, calificaciones…), incluidos los que NO vengan de esta migración y el juego base sembrado con
-- «npm run seed». Solo conserva el esquema y los datos de referencia de la migración 0001 (roles, permisos y roles_permisos).
-- Úsalo únicamente en desarrollo.
--
-- pedido_eventos es de solo-inserción (triggers que rechazan UPDATE/DELETE/TRUNCATE): se desactivan sus triggers
-- de usuario durante el vaciado y se reactivan al terminar, todo dentro de la transacción del migrador.
-- Archivo generado por «npm run db:sql-demo».
-- =============================================================================

ALTER TABLE public.pedido_eventos DISABLE TRIGGER USER;

TRUNCATE TABLE
${lista};

ALTER TABLE public.pedido_eventos ENABLE TRIGGER USER;
`;
}
