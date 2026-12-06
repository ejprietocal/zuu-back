/**
 * Genera el SQL de las migraciones `0106_fotos_datos_demo` y `0110_categorias_fotos_datos_demo` a partir del dataset de fotos de
 * demostración (`seeds/data/fotos-demo.json`, copia idéntica del que usa el mock del front). Funciones puras y determinísticas: el mismo
 * JSON da el mismo archivo, byte a byte (`datos-fotos.spec.ts` lo comprueba). La CLI que escribe los archivos es
 * `cli/generar-sql-fotos.ts` (`npm run db:sql-fotos`).
 *
 * Qué hace: pone enlaces (URL) a fotos libres en los datos de demostración, para ver el catálogo «lleno»:
 *   - `productos.imagen` por nombre del producto (y, para lo que no tenga foto propia, la foto de respaldo de su categoría);
 *   - `establecimientos.imagen`/`galeria` y `experiencias.imagen`/`galeria` por id (los de la 0102);
 *   - `profesionales.foto` por correo del usuario (columna creada por la 0006);
 *   - (0110) `categorias.imagen`, la foto de portada de cada categoría (columna creada por la 0010), con las mismas fotos de
 *     respaldo por categoría.
 *
 * Qué NO hace: no descarga ni guarda archivos (solo enlaces) y no pisa lo que ya tenga foto: todos los UPDATE llevan
 * `IS NULL` (o galería vacía), así que una foto real que cargue un usuario nunca se sobrescribe. El `.down` solo deja en NULL
 * las filas cuyo valor sigue siendo exactamente uno de estos enlaces.
 */

export interface FuenteFoto {
  url: string;
  titulo: string;
  autor: string;
  licencia: string;
  /** Página del archivo en su sitio de origen (atribución). */
  origen: string;
}

export interface GaleriaDemo {
  imagen: string;
  galeria: string[];
}

export interface DatosFotos {
  fuentes: Record<string, FuenteFoto>;
  /** Nombre exacto del producto → id de fuente. */
  productos: Record<string, string>;
  /** Slug de la categoría → id de fuente (respaldo para productos sin foto propia). */
  categorias: Record<string, string>;
  /** Id del establecimiento → portada y galería (ids de fuente). */
  establecimientos: Record<string, GaleriaDemo>;
  /** Id de la experiencia → imagen y galería (ids de fuente). */
  experiencias: Record<string, GaleriaDemo>;
  /** Correo del profesional → id de fuente. */
  profesionales: Record<string, string>;
}

const q = (valor: string): string => `'${valor.replaceAll("'", "''")}'`;
const lista = (valores: readonly string[]): string => `ARRAY[${valores.map(q).join(', ')}]::text[]`;
const filas = (items: readonly string[]): string => items.map((f) => `  (${f})`).join(',\n');
const ordenar = <T>(entradas: [string, T][]): [string, T][] => entradas.toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

/** Resuelve un id de fuente a su URL; falla con un mensaje claro si el dataset está inconsistente. */
function urlDe(d: DatosFotos, id: string, donde: string): string {
  const f = d.fuentes[id];
  if (!f) throw new Error(`fotos-demo.json: la fuente «${id}» (${donde}) no existe`);
  return f.url;
}

const ENCABEZADO = (resumen: string): string => `-- =============================================================================
-- Zu-Agroo · Migración 0106 · Fotos de demostración (por enlace)
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-fotos»
-- (src/database/seeds/fotos-sql.ts) a partir de src/database/seeds/data/fotos-demo.json, el dataset canónico que el mock del
-- front usa con una copia idéntica. Mismo JSON = mismo archivo, byte a byte. Los créditos de cada foto están en
-- docs/creditos-fotos.md.
--
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\\./) la omite con
-- INCLUIR_DATOS_DEMO=false, igual que la 0100 a 0104. Corre DESPUÉS de ellas (necesita los productos, los establecimientos y
-- las experiencias de la demo) y de la 0006 (columna \`profesionales.foto\`).
--
${resumen}
--
-- Son solo ENLACES a fotos libres (Wikimedia Commons): no se descarga ni se guarda ningún archivo. No pisa nada: cada UPDATE
-- solo toca filas sin foto, así que una foto que cargue un usuario real nunca se sobrescribe.
-- =============================================================================
`;

/** `up` y `down` de la migración 0106. */
export function construirSqlFotos(d: DatosFotos): { up: string; down: string } {
  const productos = ordenar(Object.entries(d.productos)).map(([nombre, id]) => ({ nombre, url: urlDe(d, id, `producto «${nombre}»`) }));
  const categorias = ordenar(Object.entries(d.categorias)).map(([slug, id]) => ({ slug, url: urlDe(d, id, `categoría ${slug}`) }));
  const gal = (mapa: Record<string, GaleriaDemo>, que: string) =>
    ordenar(Object.entries(mapa)).map(([id, g]) => ({
      id,
      imagen: urlDe(d, g.imagen, `${que} ${id}`),
      galeria: g.galeria.map((f) => urlDe(d, f, `${que} ${id} (galería)`)),
    }));
  const establecimientos = gal(d.establecimientos, 'establecimiento');
  const experiencias = gal(d.experiencias, 'experiencia');
  const profesionales = ordenar(Object.entries(d.profesionales)).map(([email, id]) => ({ email, url: urlDe(d, id, `profesional ${email}`) }));

  const todas = new Set<string>([
    ...productos.map((p) => p.url),
    ...categorias.map((c) => c.url),
    ...establecimientos.flatMap((e) => [e.imagen, ...e.galeria]),
    ...experiencias.flatMap((e) => [e.imagen, ...e.galeria]),
    ...profesionales.map((p) => p.url),
  ]);

  const resumen = [
    '-- Contenido',
    `--   * ${productos.length} nombres de producto con foto (más ${categorias.length} fotos de respaldo por categoría).`,
    `--   * ${establecimientos.length} establecimientos y ${experiencias.length} experiencias con portada y galería.`,
    `--   * ${profesionales.length} fotos de perfil de profesionales (retratos de relleno para la demostración).`,
    `--   * ${todas.size} fotos distintas.`,
  ].join('\n');

  const up = `${ENCABEZADO(resumen)}
-- -----------------------------------------------------------------------------
-- 1. Productos: foto por nombre del producto
-- -----------------------------------------------------------------------------

UPDATE productos p
   SET imagen = v.url
  FROM (VALUES
${filas(productos.map((p) => `${q(p.nombre)}, ${q(p.url)}`))}
  ) AS v(nombre, url)
 WHERE p.nombre = v.nombre
   AND p.imagen IS NULL;

-- Respaldo: lo que no tenga foto propia usa la de su categoría.
UPDATE productos p
   SET imagen = v.url
  FROM (VALUES
${filas(categorias.map((c) => `${q(c.slug)}, ${q(c.url)}`))}
  ) AS v(slug, url)
  JOIN categorias c ON c.slug = v.slug
 WHERE p.categoria_id = c.id
   AND p.imagen IS NULL;

-- -----------------------------------------------------------------------------
-- 2. Establecimientos de Experiencias: portada y galería
-- -----------------------------------------------------------------------------

UPDATE establecimientos e
   SET imagen = v.imagen,
       galeria = v.galeria
  FROM (VALUES
${filas(establecimientos.map((e) => `'${e.id}'::uuid, ${q(e.imagen)}, ${lista(e.galeria)}`))}
  ) AS v(id, imagen, galeria)
 WHERE e.id = v.id
   AND e.imagen IS NULL
   AND cardinality(e.galeria) = 0;

-- -----------------------------------------------------------------------------
-- 3. Experiencias: imagen y galería
-- -----------------------------------------------------------------------------

UPDATE experiencias x
   SET imagen = v.imagen,
       galeria = v.galeria
  FROM (VALUES
${filas(experiencias.map((e) => `'${e.id}'::uuid, ${q(e.imagen)}, ${lista(e.galeria)}`))}
  ) AS v(id, imagen, galeria)
 WHERE x.id = v.id
   AND x.imagen IS NULL
   AND cardinality(x.galeria) = 0;

-- -----------------------------------------------------------------------------
-- 4. Profesionales: foto de perfil (por correo del usuario)
-- -----------------------------------------------------------------------------

UPDATE profesionales p
   SET foto = v.url
  FROM (VALUES
${filas(profesionales.map((p) => `${q(p.email)}, ${q(p.url)}`))}
  ) AS v(email, url)
  JOIN usuarios u ON lower(u.email) = lower(v.email)
 WHERE p.usuario_id = u.id
   AND p.foto IS NULL;
`;

  const down = `-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0106 · Fotos de demostración
-- =============================================================================
-- ARCHIVO GENERADO (npm run db:sql-fotos). Deja sin foto SOLO las filas cuyo valor sigue siendo exactamente uno de los
-- enlaces que puso la 0106: una foto distinta (la de un usuario real) no se toca.
-- =============================================================================

UPDATE productos
   SET imagen = NULL
 WHERE imagen = ANY (${lista([...new Set([...productos.map((p) => p.url), ...categorias.map((c) => c.url)])].toSorted())});

UPDATE establecimientos
   SET imagen = NULL,
       galeria = '{}'
 WHERE id IN (${establecimientos.map((e) => `'${e.id}'::uuid`).join(', ')})
   AND imagen = ANY (${lista([...new Set(establecimientos.map((e) => e.imagen))].toSorted())});

UPDATE experiencias
   SET imagen = NULL,
       galeria = '{}'
 WHERE id IN (${experiencias.map((e) => `'${e.id}'::uuid`).join(', ')})
   AND imagen = ANY (${lista([...new Set(experiencias.map((e) => e.imagen))].toSorted())});

UPDATE profesionales
   SET foto = NULL
 WHERE foto = ANY (${lista([...new Set(profesionales.map((p) => p.url))].toSorted())});
`;

  return { up, down };
}

/**
 * `up` y `down` de la migración 0110: la foto de PORTADA de cada categoría (`categorias.imagen`, columna de la 0010), con las
 * mismas fotos de respaldo por categoría que la 0106 usa para los productos sin foto propia (`categorias` del dataset).
 */
export function construirSqlFotosCategorias(d: DatosFotos): { up: string; down: string } {
  const categorias = ordenar(Object.entries(d.categorias)).map(([slug, id]) => ({ slug, url: urlDe(d, id, `categoría ${slug}`) }));
  const valores = filas(categorias.map((c) => `${q(c.slug)}, ${q(c.url)}`));

  const up = `-- =============================================================================
-- Zu Agro · Migración 0110 · Fotos de portada de las categorías (demostración, por enlace)
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-fotos» (src/database/seeds/fotos-sql.ts) a partir de la
-- clave «categorias» de src/database/seeds/data/fotos-demo.json (las mismas fotos de respaldo por categoría de la 0106). Mismo
-- JSON = mismo archivo, byte a byte. Los créditos de cada foto están en docs/creditos-fotos.md.
--
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\\./) la omite con
-- INCLUIR_DATOS_DEMO=false. Corre DESPUÉS de la 0010 (columna \`categorias.imagen\`); las categorías ya existen (0009).
--
-- Contenido: ${categorias.length} categorías con un ENLACE a una foto libre de Wikimedia Commons en \`categorias.imagen\`. No se
-- descarga ni se guarda ningún archivo y no pisa nada: solo toca categorías sin enlace. Una foto que suba el administrador
-- (\`categoria_imagenes\`) tiene prioridad sobre el enlace, así que tampoco la tapa.
-- =============================================================================

UPDATE categorias c
   SET imagen = v.url
  FROM (VALUES
${valores}
  ) AS v(slug, url)
 WHERE c.slug = v.slug
   AND c.imagen IS NULL;
`;

  const down = `-- =============================================================================
-- Zu Agro · Reversión de la migración 0110 · Fotos de portada de las categorías
-- =============================================================================
-- ARCHIVO GENERADO (npm run db:sql-fotos). Deja sin enlace SOLO las categorías cuyo valor sigue siendo exactamente el enlace que
-- puso la 0110: un enlace distinto no se toca, ni tampoco las fotos subidas por el administrador (\`categoria_imagenes\`).
-- =============================================================================

UPDATE categorias c
   SET imagen = NULL
  FROM (VALUES
${valores}
  ) AS v(slug, url)
 WHERE c.slug = v.slug
   AND c.imagen = v.url;
`;

  return { up, down };
}
