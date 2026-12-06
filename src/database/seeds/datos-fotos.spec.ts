import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esMigracionDeDatosDemo, leerMigraciones } from '../migrador.js';
import { construirSqlFotos, construirSqlFotosCategorias, type DatosFotos } from './fotos-sql.js';

const MIGRACIONES = join(import.meta.dirname, '..', 'migrations');
const leer = (...ruta: string[]): string => readFileSync(join(import.meta.dirname, ...ruta), 'utf8');
const datos = JSON.parse(leer('data', 'fotos-demo.json')) as DatosFotos;
const experiencias = JSON.parse(leer('data', 'experiencias.json')) as { establecimientos: { id: string }[]; experiencias: { id: string }[] };
const sql0100 = readFileSync(join(MIGRACIONES, '0100_datos_demo.up.sql'), 'utf8');
const migracion = (archivo: string): string => readFileSync(join(MIGRACIONES, archivo), 'utf8');

const LICENCIA_LIBRE = /^(CC0|Public domain|CC BY \d\.\d|CC BY-SA \d\.\d)/;
const URL_DE_FOTO = /^https:\/\/(thumb|upload|commons)\.wikimedia\.org\//;
const CATEGORIAS = ['agricultura', 'agroindustria', 'avicultura', 'ganaderia', 'maquinaria', 'piscicultura', 'porcicultura'];

/** Nombres de producto de la migración 0100 (la tabla `productos`). */
function nombresDeProductos(): Set<string> {
  const nombres = new Set<string>();
  for (const bloque of sql0100.matchAll(/INSERT INTO public\.productos \([^)]*\) VALUES\n([\s\S]*?);\n/g)) {
    for (const linea of bloque[1].split('\n')) {
      const m = /^\s*\('[0-9a-f-]{36}', '[^']*', '[0-9a-f-]{36}', '[0-9a-f-]{36}', (?:NULL|'[^']*'), '((?:[^']|'')*)'/.exec(linea);
      if (m) nombres.add(m[1].replaceAll("''", "'"));
    }
  }
  return nombres;
}

/** Correos de los profesionales de la migración 0100 (usuarios cuyo id está en `profesionales`). */
function correosDeProfesionales(): string[] {
  const usuarios = new Map<string, string>();
  const u = /INSERT INTO public\.usuarios \([^)]*\) VALUES\n([\s\S]*?);\n/.exec(sql0100);
  for (const linea of (u?.[1] ?? '').split('\n')) {
    const m = /^\s*\('([0-9a-f-]{36})', '(?:[^']|'')*', '([^']*)'/.exec(linea);
    if (m) usuarios.set(m[1], m[2]);
  }
  const p = /INSERT INTO public\.profesionales \([^)]*\) VALUES\n([\s\S]*?);\n/.exec(sql0100);
  const correos: string[] = [];
  for (const linea of (p?.[1] ?? '').split('\n')) {
    const m = /^\s*\('[0-9a-f-]{36}', '([0-9a-f-]{36})'/.exec(linea);
    if (m && usuarios.has(m[1])) correos.push(usuarios.get(m[1])!);
  }
  return correos;
}

describe('dataset de fotos de demostración (seeds/data/fotos-demo.json)', () => {
  it('cada fuente es un enlace https a Wikimedia Commons (máx. 500 caracteres) con licencia libre y página de origen', () => {
    const ids = Object.keys(datos.fuentes);
    expect(ids.length).toBeGreaterThan(150);
    for (const [id, f] of Object.entries(datos.fuentes)) {
      expect(f.url, id).toMatch(URL_DE_FOTO);
      expect(f.url.length, id).toBeLessThanOrEqual(500);
      expect(f.licencia, id).toMatch(LICENCIA_LIBRE);
      expect(f.titulo.length, id).toBeGreaterThan(0);
      expect(f.origen, id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });

  it('todas las referencias apuntan a una fuente que existe y ninguna fuente queda sin usar', () => {
    const usadas = new Set<string>([
      ...Object.values(datos.productos),
      ...Object.values(datos.categorias),
      ...Object.values(datos.profesionales),
      ...Object.values(datos.establecimientos).flatMap((g) => [g.imagen, ...g.galeria]),
      ...Object.values(datos.experiencias).flatMap((g) => [g.imagen, ...g.galeria]),
    ]);
    for (const id of usadas) expect(datos.fuentes, id).toHaveProperty(id);
    expect([...usadas].toSorted()).toEqual(Object.keys(datos.fuentes).toSorted());
  });

  it('cubre los 288 nombres de producto de la 0100, las 7 categorías y todo el dataset de Experiencias (mismos ids que la 0102)', () => {
    const nombres = nombresDeProductos();
    expect(nombres.size).toBe(288);
    expect(Object.keys(datos.productos).toSorted()).toEqual([...nombres].toSorted());
    expect(Object.keys(datos.categorias).toSorted()).toEqual(CATEGORIAS);
    expect(Object.keys(datos.establecimientos).toSorted()).toEqual(experiencias.establecimientos.map((e) => e.id).toSorted());
    expect(Object.keys(datos.experiencias).toSorted()).toEqual(experiencias.experiencias.map((e) => e.id).toSorted());
  });

  it('respeta los límites de galería (3 por establecimiento y 2 por experiencia) sin repetir fotos en una misma ficha', () => {
    for (const [id, g] of Object.entries(datos.establecimientos)) {
      expect(g.galeria.length, id).toBeLessThanOrEqual(3);
      expect(new Set([g.imagen, ...g.galeria]).size, id).toBe(1 + g.galeria.length);
    }
    for (const [id, g] of Object.entries(datos.experiencias)) {
      expect(g.galeria.length, id).toBeLessThanOrEqual(2);
      expect(new Set([g.imagen, ...g.galeria]).size, id).toBe(1 + g.galeria.length);
    }
  });

  it('trae 17 retratos y cubre a los 8 profesionales de la 0100', () => {
    expect(Object.keys(datos.profesionales)).toHaveLength(17);
    const correos = correosDeProfesionales();
    expect(correos).toHaveLength(8);
    for (const c of correos) expect(datos.profesionales, c).toHaveProperty([c]);
  });
});

describe('migración 0106_fotos_datos_demo (generada desde el dataset)', () => {
  const { up, down } = construirSqlFotos(datos);

  it('los archivos de migraciones coinciden con lo que genera el código (no se editan a mano)', () => {
    expect(migracion('0106_fotos_datos_demo.up.sql')).toBe(up);
    expect(migracion('0106_fotos_datos_demo.down.sql')).toBe(down);
  });

  it('es determinística: el mismo dataset da los mismos archivos, byte a byte', () => {
    const otra = construirSqlFotos(structuredClone(datos));
    expect(otra.up).toBe(up);
    expect(otra.down).toBe(down);
  });

  it('el nombre la marca como migración de datos de demostración (INCLUIR_DATOS_DEMO=false la omite)', () => {
    expect(esMigracionDeDatosDemo('0106_fotos_datos_demo.up.sql')).toBe(true);
    expect(esMigracionDeDatosDemo('0106_fotos_datos_demo.down.sql')).toBe(true);
  });

  it('solo actualiza (nunca borra ni elimina) y no pisa lo que ya tenga foto', () => {
    expect(up).not.toMatch(/\b(DELETE|DROP|TRUNCATE|INSERT)\b/);
    const updates = up.match(/^UPDATE /gm) ?? [];
    expect(updates).toHaveLength(5);
    // cada UPDATE termina con una guarda IS NULL (o galería vacía)
    expect((up.match(/\bIS NULL\b/g) ?? []).length).toBeGreaterThanOrEqual(updates.length);
    expect(down).not.toMatch(/\b(DELETE|DROP|TRUNCATE)\b/);
  });

  it('un dataset inconsistente falla con un mensaje claro (no genera SQL a medias)', () => {
    expect(() => construirSqlFotos({ ...datos, productos: { Huevo: 'no-existe' } })).toThrow(/la fuente «no-existe»/);
  });
});

describe('migración 0110_categorias_fotos_datos_demo (foto de portada de cada categoría, generada desde el dataset)', () => {
  const { up, down } = construirSqlFotosCategorias(datos);
  /** Pares `(slug, url)` del bloque VALUES de un script. */
  const pares = (sql: string): [string, string][] =>
    [...sql.matchAll(/^ {2}\('([a-z]+)', '([^']+)'\)/gm)].map((m) => [m[1], m[2]]);

  it('los archivos de migraciones coinciden con lo que genera el código (no se editan a mano) y es determinística', () => {
    expect(migracion('0110_categorias_fotos_datos_demo.up.sql')).toBe(up);
    expect(migracion('0110_categorias_fotos_datos_demo.down.sql')).toBe(down);
    const otra = construirSqlFotosCategorias(structuredClone(datos));
    expect(otra.up).toBe(up);
    expect(otra.down).toBe(down);
  });

  it('es de datos de demostración (INCLUIR_DATOS_DEMO=false la omite) y corre después de la 0010 y de la 0106', async () => {
    expect(esMigracionDeDatosDemo('0110_categorias_fotos_datos_demo.up.sql')).toBe(true);
    expect(esMigracionDeDatosDemo('0010_categorias_imagen.up.sql')).toBe(false);
    const v = (await leerMigraciones(MIGRACIONES, () => false)).map((m) => m.version);
    expect(v.indexOf('0010')).toBeGreaterThan(v.indexOf('0009'));
    expect(v.indexOf('0010')).toBeLessThan(v.indexOf('0100'));
    expect(v.indexOf('0110')).toBeGreaterThan(v.indexOf('0106'));
  });

  it('pone en las 7 categorías las mismas fotos de respaldo que la 0106 usa para los productos (enlaces https, ≤ 500)', () => {
    const esperados = CATEGORIAS.map((slug): [string, string] => [slug, datos.fuentes[datos.categorias[slug]].url]);
    expect(pares(up)).toEqual(esperados);
    expect(pares(down)).toEqual(esperados);
    for (const [, url] of esperados) {
      expect(url).toMatch(/^https:\/\//);
      expect(url.length).toBeLessThanOrEqual(500);
      expect(migracion('0106_fotos_datos_demo.up.sql')).toContain(url);
    }
  });

  it('solo actualiza categorias.imagen, sin pisar un enlace existente; el down solo borra el enlace exacto de cada categoría', () => {
    const sentencias = (sql: string) => sql.replace(/^--.*$/gm, '');
    expect(sentencias(up)).not.toMatch(/\b(DELETE|DROP|TRUNCATE|INSERT|ALTER)\b/);
    expect(sentencias(up).match(/^UPDATE (\w+)/gm)).toEqual(['UPDATE categorias']);
    expect(up).toMatch(/AND c\.imagen IS NULL;\n$/);
    expect(sentencias(down)).not.toMatch(/\b(DELETE|DROP|TRUNCATE|INSERT|ALTER)\b/);
    expect(sentencias(down).match(/^UPDATE (\w+)/gm)).toEqual(['UPDATE categorias']);
    expect(down).toMatch(/WHERE c\.slug = v\.slug\n {3}AND c\.imagen = v\.url;\n$/);
    expect(sentencias(up)).not.toMatch(/categoria_imagenes/);
  });

  it('un dataset inconsistente falla con un mensaje claro', () => {
    expect(() => construirSqlFotosCategorias({ ...datos, categorias: { avicultura: 'no-existe' } })).toThrow(
      /la fuente «no-existe» \(categoría avicultura\)/,
    );
  });
});
