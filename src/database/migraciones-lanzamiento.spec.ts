/**
 * Pruebas sin base de datos de las migraciones de la puesta en marcha: 0009 (datos de referencia) y 0107 (marca «Zu Agro»).
 * Las e2e (`test/migraciones-lanzamiento.e2e-spec.ts`) las aplican de verdad en los tres escenarios.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { excluirDelEsquemaDeDemo } from './datos-demo/base-temporal.js';
import { esMigracionDeDatosDeReferencia, esMigracionDeDatosDemo, leerMigraciones } from './migrador.js';

const DIRECTORIO = join(import.meta.dirname, 'migrations');
const leer = (archivo: string): string => readFileSync(join(DIRECTORIO, archivo), 'utf8');

/** El INSERT completo de una tabla (hasta su `ON CONFLICT DO NOTHING;`). */
function insertDe(sql: string, tabla: string): string {
  const inicio = sql.indexOf(`INSERT INTO public.${tabla} `);
  expect(inicio, tabla).toBeGreaterThanOrEqual(0);
  expect(sql.indexOf(`INSERT INTO public.${tabla} `, inicio + 1), `${tabla} en un solo INSERT`).toBe(-1);
  const fin = sql.indexOf(' ON CONFLICT DO NOTHING;\n', inicio);
  return sql.slice(inicio, fin + ' ON CONFLICT DO NOTHING;\n'.length);
}

const idsDe = (sql: string): string[] =>
  [...sql.matchAll(/'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'/g)].map((m) => m[1]);
/** Solo el id de cada fila (primera columna de cada tupla del VALUES). */
const idsDeFilas = (insert: string): string[] => [...insert.matchAll(/^\t\('([0-9a-f-]{36})'/gm)].map((m) => m[1]);

describe('migración 0009 · datos de referencia', () => {
  const up = leer('0009_datos_referencia.up.sql');
  const down = leer('0009_datos_referencia.down.sql');
  const demo = leer('0100_datos_demo.up.sql');
  const TABLAS = ['departamentos', 'municipios', 'categorias'] as const;

  it('NO es de demostración (corre con INCLUIR_DATOS_DEMO=false) y corre antes que la 0100', async () => {
    expect(esMigracionDeDatosDemo('0009_datos_referencia.up.sql')).toBe(false);
    expect(esMigracionDeDatosDeReferencia('0009_datos_referencia.up.sql')).toBe(true);
    expect(esMigracionDeDatosDeReferencia('0100_datos_demo.up.sql')).toBe(false);
    const v = (await leerMigraciones(DIRECTORIO, () => false)).map((m) => m.version);
    expect(v.indexOf('0009')).toBeGreaterThan(v.indexOf('0006'));
    expect(v.indexOf('0009')).toBeLessThan(v.indexOf('0100'));
  });

  it('copia LITERAL de los INSERT de la 0100: mismos id, textos y fechas (así la 0100 los omite sin fallar)', () => {
    for (const t of TABLAS) expect(insertDe(up, t), t).toBe(insertDe(demo, t));
  });

  it('trae 23 departamentos, 153 municipios y 7 categorías, sin id repetidos', () => {
    const cuentas = TABLAS.map((t) => idsDeFilas(insertDe(up, t)));
    expect(cuentas.map((c) => c.length)).toEqual([23, 153, 7]);
    const todos = cuentas.flat();
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('solo inserta datos de referencia, con ON CONFLICT DO NOTHING y sin BEGIN/COMMIT', () => {
    const sentencias = up.replace(/^--.*$/gm, '');
    expect([...sentencias.matchAll(/INSERT INTO public\.(\w+)/g)].map((m) => m[1])).toEqual([...TABLAS]);
    expect(sentencias).not.toMatch(/\b(UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i);
    expect(sentencias).not.toMatch(/^\s*(BEGIN|COMMIT)\b/im);
    expect(sentencias.match(/ON CONFLICT DO NOTHING;/g)).toHaveLength(3);
  });

  it('el juego pequeño de seeds/data es un subconjunto con los mismos id (sembrar encima no choca)', () => {
    const json = (archivo: string): { id: string }[] =>
      JSON.parse(readFileSync(join(import.meta.dirname, 'seeds', 'data', archivo), 'utf8')) as { id: string }[];
    for (const [archivo, tabla] of [
      ['departamentos.json', 'departamentos'],
      ['municipios.json', 'municipios'],
      ['categorias.json', 'categorias'],
    ] as const) {
      const ids = new Set(idsDeFilas(insertDe(up, tabla)));
      for (const fila of json(archivo)) expect(ids.has(fila.id), `${archivo} ${fila.id}`).toBe(true);
    }
  });

  it('la reversión borra exactamente esas filas, de las hijas a las madres (categorías, municipios, departamentos)', () => {
    const borrados = [...down.matchAll(/DELETE FROM public\.(\w+) WHERE id IN \(([^)]*)\)/g)];
    expect(borrados.map((m) => m[1])).toEqual(['categorias', 'municipios', 'departamentos']);
    for (const [, tabla, lista] of borrados) {
      expect(idsDe(lista).sort(), tabla).toEqual(idsDeFilas(insertDe(up, tabla)).sort());
    }
  });

  it('el generador histórico de la 0100 prepara su esquema SIN la 0009 (la 0100 ya trae esas filas)', () => {
    expect(excluirDelEsquemaDeDemo('0009_datos_referencia.up.sql')).toBe(true);
    expect(excluirDelEsquemaDeDemo('0006_profesionales_foto.up.sql')).toBe(false);
  });
});

describe('migración 0107 · marca «Zu Agro»', () => {
  const up = leer('0107_marca_zu_agro.up.sql');
  const down = leer('0107_marca_zu_agro.down.sql');
  const sinComentarios = (sql: string): string => sql.replace(/^--.*$/gm, '');

  it('NO es de demostración (también corre sin demo) y corre después de todas las demás de hoy (0106)', async () => {
    expect(esMigracionDeDatosDemo('0107_marca_zu_agro.up.sql')).toBe(false);
    const v = (await leerMigraciones(DIRECTORIO, () => false)).map((m) => m.version);
    expect(v.indexOf('0107')).toBeGreaterThan(v.indexOf('0106'));
  });

  it('subida y reversión recorren las mismas columnas', () => {
    /** Los pares (tabla, columna) del `FROM (VALUES …) AS v(tabla, columna)`. */
    const columnas = (sql: string): string[] => {
      const lista = /FROM \(VALUES([\s\S]*?)\) AS v\(tabla, columna\)/.exec(sql);
      expect(lista).not.toBeNull();
      return [...lista![1].matchAll(/\('(\w+)',\s+'(\w+)'\)/g)].map((m) => `${m[1]}.${m[2]}`);
    };
    expect(columnas(up)).toHaveLength(15);
    expect(columnas(up)).toEqual(columnas(down));
    expect(columnas(up)).toEqual(
      expect.arrayContaining([
        'roles.descripcion',
        'membresia_planes.nombre',
        'membresia_planes.descripcion',
        'establecimientos.motivo_suspension',
        'experiencias.descripcion',
      ]),
    );
    // nunca correos, slugs ni nombres propios de tiendas o establecimientos
    expect(columnas(up).filter((c) => /\.(email|slug)$|^(aliados|establecimientos)\.nombre$/.test(c))).toEqual([]);
  });

  it('solo cambia filas que contienen la marca vieja y no abre transacciones', () => {
    expect(sinComentarios(up)).toMatch(/WHERE strpos\(%I, %L\) > 0/);
    expect(sinComentarios(down)).toMatch(/WHERE %I ~ %L/);
    // el único BEGIN es el del bloque DO (PL/pgSQL), no una transacción
    for (const sql of [up, down]) expect(sinComentarios(sql)).not.toMatch(/^\s*(BEGIN|COMMIT)\s*;/im);
    expect(sinComentarios(up)).not.toMatch(/pedido_eventos/);
  });

  it('la reversión devuelve los comentarios de la 0004 a su texto original', () => {
    const original = leer('0004_experiencias.up.sql');
    for (const texto of [
      'Establecimiento rural de Zu-Agroo Experiencias. Visible al público solo si estado = publicado (y completo: invariante I1 del servicio).',
      'Información validada por Zu-Agroo. NO equivale a una certificación oficial.',
    ]) {
      expect(original).toContain(`'${texto}'`);
      expect(down).toContain(`'${texto}'`);
      expect(down).toContain(`'${texto.replace('Zu-Agroo', 'Zu Agro')}'`);
    }
  });
});
