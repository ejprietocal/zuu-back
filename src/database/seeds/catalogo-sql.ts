/**
 * Genera el SQL de la migración `0108_catalogo_datos_demo` a partir del dataset de secciones de demostración
 * (`seeds/data/catalogo-demo.json`, copia idéntica del que usa el mock del front). Funciones puras y determinísticas: el
 * mismo JSON da el mismo archivo, byte a byte (`datos-catalogo.spec.ts` lo comprueba). La CLI que escribe los archivos es
 * `cli/generar-sql-catalogo.ts` (`npm run db:sql-catalogo`).
 *
 * Qué hace: crea las secciones del catálogo propio de las tiendas de demostración (ids fijos: md5 del slug y el nombre) y
 * pone cada producto de esas tiendas en la PRIMERA sección (en orden) que tenga un prefijo con el que empiece su nombre en
 * minúsculas y sin tildes. Lo que no coincide queda sin sección («Otros productos»).
 *
 * Qué NO hace: no pisa nada. Las secciones que ya existan con el mismo nombre se respetan (`ON CONFLICT DO NOTHING`) y
 * solo se asignan productos que aún no tienen sección. El `.down` borra únicamente las secciones de este archivo, por id;
 * sus productos quedan sin sección (FK `ON DELETE SET NULL`).
 */

export interface SeccionDemo {
  nombre: string;
  /** Prefijos del nombre del producto, ya en minúsculas y sin tildes. */
  prefijos: string[];
}

export interface TiendaDemo {
  /** Slug de la tienda. */
  aliado: string;
  secciones: SeccionDemo[];
}

export interface DatosCatalogo {
  descripcion?: string;
  tiendas: TiendaDemo[];
}

/** Semilla del id de cada sección de demostración: `md5('zuagro-catalogo-demo:' || slug || ':' || nombre)::uuid`. */
export const SEMILLA_ID = 'zuagro-catalogo-demo:';

const q = (valor: string): string => `'${valor.replaceAll("'", "''")}'`;
const filas = (items: readonly string[]): string => items.map((f) => `  (${f})`).join(',\n');

/** Las reglas en el orden en que se aplican: (tienda, sección, orden de la sección, prefijo). */
export function reglasDe(d: DatosCatalogo): { aliado: string; seccion: string; orden: number; prefijo: string }[] {
  return d.tiendas.flatMap((t) =>
    t.secciones.flatMap((s, i) =>
      s.prefijos.map((prefijo) => ({ aliado: t.aliado, seccion: s.nombre, orden: i + 1, prefijo })),
    ),
  );
}

/**
 * Equivalente en TypeScript del UPDATE de la migración (y del mock del front): la primera sección de la tienda, en su
 * orden, con un prefijo con el que empiece el nombre del producto en minúsculas y sin tildes; `null` = sin sección.
 */
export function seccionDemoDe(nombreProducto: string, tienda: TiendaDemo): string | null {
  const nombre = nombreProducto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return tienda.secciones.find((s) => s.prefijos.some((p) => nombre.startsWith(p)))?.nombre ?? null;
}

/** Valida el dataset y falla con un mensaje claro (nombres de 2 a 40, sin repetir por tienda; prefijos ya normalizados). */
export function validarDatosCatalogo(d: DatosCatalogo): void {
  const tiendas = new Set<string>();
  for (const t of d.tiendas) {
    if (tiendas.has(t.aliado)) throw new Error(`catalogo-demo.json: la tienda «${t.aliado}» está repetida`);
    tiendas.add(t.aliado);
    const nombres = new Set<string>();
    for (const s of t.secciones) {
      if (s.nombre !== s.nombre.trim() || s.nombre.length < 2 || s.nombre.length > 40) {
        throw new Error(
          `catalogo-demo.json: «${s.nombre}» (${t.aliado}) debe tener de 2 a 40 letras, sin espacios extremos`,
        );
      }
      if (nombres.has(s.nombre.toLowerCase()))
        throw new Error(`catalogo-demo.json: «${s.nombre}» se repite en ${t.aliado}`);
      nombres.add(s.nombre.toLowerCase());
      for (const p of s.prefijos) {
        const normal = p.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        if (!p || p !== normal)
          throw new Error(`catalogo-demo.json: el prefijo «${p}» debe ir en minúsculas y sin tildes`);
      }
    }
  }
}

const ENCABEZADO = (
  resumen: string,
): string => `-- =============================================================================
-- Zu Agro · Migración 0108 · Secciones de demostración del catálogo de cada tienda
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-catalogo»
-- (src/database/seeds/catalogo-sql.ts) a partir de src/database/seeds/data/catalogo-demo.json, el dataset canónico que el
-- mock del front usa con una copia idéntica. Mismo JSON = mismo archivo, byte a byte.
--
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\\./) la omite con
-- INCLUIR_DATOS_DEMO=false. Corre DESPUÉS de la 0100 (necesita sus tiendas y productos) y de la 0007 (tabla
-- \`catalogo_secciones\` y columna \`productos.seccion_id\`).
--
${resumen}
--
-- No pisa nada: una sección que ya exista con el mismo nombre se respeta y solo se asignan productos sin sección.
-- =============================================================================
`;

/** `up` y `down` de la migración 0108. */
export function construirSqlCatalogo(d: DatosCatalogo): { up: string; down: string } {
  validarDatosCatalogo(d);
  const reglas = reglasDe(d);
  const secciones = d.tiendas.flatMap((t) =>
    t.secciones.map((s, i) => ({ aliado: t.aliado, nombre: s.nombre, orden: i + 1 })),
  );
  const resumen = [
    '-- Contenido',
    `--   * ${secciones.length} secciones en ${d.tiendas.length} tiendas (${d.tiendas.map((t) => t.aliado).join(', ')}).`,
    `--   * ${reglas.length} prefijos de nombre para asignar los productos (gana la primera sección, en su orden).`,
  ].join('\n');

  const up = `${ENCABEZADO(resumen)}
-- -----------------------------------------------------------------------------
-- 1. Secciones (id fijo = md5 del slug y el nombre; las tiendas que no existan se omiten)
-- -----------------------------------------------------------------------------

INSERT INTO catalogo_secciones (id, aliado_id, nombre, orden)
SELECT md5(${q(SEMILLA_ID)} || v.aliado || ':' || v.nombre)::uuid, a.id, v.nombre, v.orden
  FROM (VALUES
${filas(secciones.map((s) => `${q(s.aliado)}, ${q(s.nombre)}, ${s.orden}`))}
  ) AS v(aliado, nombre, orden)
  JOIN aliados a ON a.slug = v.aliado
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Productos: cada uno a la primera sección (en orden) con un prefijo de su nombre sin tildes
-- -----------------------------------------------------------------------------

UPDATE productos p
   SET seccion_id = m.seccion_id
  FROM (
    SELECT DISTINCT ON (x.id) x.id, s.id AS seccion_id
      FROM (VALUES
${filas(reglas.map((r) => `${q(r.aliado)}, ${q(r.seccion)}, ${r.orden}, ${q(r.prefijo)}`))}
      ) AS v(aliado, seccion, orden, prefijo)
      JOIN aliados a ON a.slug = v.aliado
      JOIN catalogo_secciones s ON s.aliado_id = a.id AND lower(s.nombre) = lower(v.seccion)
      JOIN productos x ON x.aliado_id = a.id AND starts_with(unaccent(lower(x.nombre)), v.prefijo)
     WHERE x.seccion_id IS NULL
     ORDER BY x.id, v.orden, length(v.prefijo) DESC
  ) m
 WHERE p.id = m.id;
`;

  const down = `-- =============================================================================
-- Zu Agro · Reversión de la migración 0108 · Secciones de demostración del catálogo
-- =============================================================================
-- ARCHIVO GENERADO («npm run db:sql-catalogo»). Borra SOLO las secciones de demostración, por id (md5 del slug y el
-- nombre); sus productos quedan sin sección por la FK (ON DELETE SET NULL). Las secciones que hayan creado las tiendas no se
-- tocan.
-- =============================================================================

DELETE FROM catalogo_secciones s
 USING (VALUES
${filas(secciones.map((s) => `${q(s.aliado)}, ${q(s.nombre)}`))}
  ) AS v(aliado, nombre)
 WHERE s.id = md5(${q(SEMILLA_ID)} || v.aliado || ':' || v.nombre)::uuid;
`;
  return { up, down };
}
