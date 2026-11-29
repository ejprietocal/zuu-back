import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esMigracionDeDatosDemo, leerMigraciones } from '../migrador.js';
import {
  construirSqlCatalogo,
  reglasDe,
  seccionDemoDe,
  validarDatosCatalogo,
  type DatosCatalogo,
} from './catalogo-sql.js';

const MIGRACIONES = join(import.meta.dirname, '..', 'migrations');
const leer = (...ruta: string[]): string => readFileSync(join(import.meta.dirname, ...ruta), 'utf8');
const migracion = (archivo: string): string => readFileSync(join(MIGRACIONES, archivo), 'utf8');
const datos = JSON.parse(leer('data', 'catalogo-demo.json')) as DatosCatalogo;
const aliados = JSON.parse(leer('data', 'aliados.json')) as { id: string; slug: string }[];
const productos = JSON.parse(leer('data', 'productos.json')) as { nombre: string; aliadoId: string }[];

describe('dataset de secciones de demostración (seeds/data/catalogo-demo.json)', () => {
  it('es válido: tiendas sin repetir, nombres de 2 a 40 sin repetir por tienda y prefijos sin tildes', () => {
    expect(() => validarDatosCatalogo(datos)).not.toThrow();
    expect(datos.tiendas.length).toBeGreaterThanOrEqual(6);
    expect(() =>
      validarDatosCatalogo({ tiendas: [{ aliado: 'x', secciones: [{ nombre: 'A', prefijos: [] }] }] }),
    ).toThrow(/2 a 40/);
    expect(() =>
      validarDatosCatalogo({ tiendas: [{ aliado: 'x', secciones: [{ nombre: 'Huevos', prefijos: ['Huévo'] }] }] }),
    ).toThrow(/minúsculas y sin tildes/);
  });

  it('cada tienda del dataset existe en el juego de datos (mismos slugs que la 0100) y ninguna pasa de 30 secciones', () => {
    const slugs = new Set(aliados.map((a) => a.slug));
    for (const t of datos.tiendas) {
      expect(slugs.has(t.aliado), t.aliado).toBe(true);
      expect(t.secciones.length).toBeLessThanOrEqual(30);
    }
    const sql0100 = migracion('0100_datos_demo.up.sql');
    for (const t of datos.tiendas) expect(sql0100).toContain(`'${t.aliado}'`);
  });

  it('con el juego pequeño, cada tienda del dataset tiene productos en alguna sección y otros sin sección', () => {
    const porSlug = new Map(aliados.map((a) => [a.slug, a.id]));
    const asignados = (slug: string) =>
      productos
        .filter((p) => p.aliadoId === porSlug.get(slug))
        .map((p) => [
          p.nombre,
          seccionDemoDe(
            p.nombre,
            datos.tiendas.find((t) => t.aliado === slug)!,
          ),
        ]);
    expect(asignados('san-isidro')).toEqual([
      ['Huevo AA', 'Huevos'],
      ['Huevo A', 'Huevos'],
      ['Concentrado para ponedoras fase 1', 'Concentrados'],
      ['Pollita ponedora 16 semanas', 'Pollitas y pollos'],
      ['Bandeja de cartón para huevo x30', 'Empaques'],
    ]);
    expect(asignados('la-esperanza')).toEqual([
      ['Huevo AA', null],
      ['Concentrado para ponedoras fase 1', 'Concentrados y sales'],
      ['Sal mineralizada 8 % fósforo', 'Concentrados y sales'],
      ['Concentrado cerdo levante', 'Concentrados y sales'],
      ['Fertilizante compuesto 15-15-15', 'Fertilizantes'],
      ['Fumigadora de espalda 20 L', 'Equipos y herramientas'],
    ]);
    expect(
      asignados('maquiagro')
        .filter(([, s]) => s === null)
        .map(([n]) => n),
    ).toEqual([]);
  });

  it('gana la primera sección en su orden, sin importar el largo del prefijo', () => {
    const tienda = {
      aliado: 'x',
      secciones: [
        { nombre: 'Corta', prefijos: ['ba'] },
        { nombre: 'Larga', prefijos: ['bandeja'] },
      ],
    };
    expect(seccionDemoDe('Bandeja x30', tienda)).toBe('Corta');
    expect(seccionDemoDe('Guadaña', { aliado: 'x', secciones: [{ nombre: 'M', prefijos: ['guadana'] }] })).toBe('M');
  });
});

describe('migraciones del catálogo por tienda (0007 esquema y 0108 datos de demostración)', () => {
  it('el SQL de la 0108 está al día con el JSON (npm run db:sql-catalogo)', () => {
    const { up, down } = construirSqlCatalogo(datos);
    expect(migracion('0108_catalogo_datos_demo.up.sql')).toBe(up);
    expect(migracion('0108_catalogo_datos_demo.down.sql')).toBe(down);
    expect(up).toContain(`('maquiagro', 'Empaques', 6, 'estiba')`);
    expect(reglasDe(datos).length).toBeGreaterThan(100);
  });

  it('la 0108 es de datos de demostración (se omite con INCLUIR_DATOS_DEMO=false) y la 0007 no', () => {
    expect(esMigracionDeDatosDemo('0108_catalogo_datos_demo.up.sql')).toBe(true);
    expect(esMigracionDeDatosDemo('0007_catalogo_secciones.up.sql')).toBe(false);
  });

  it('la 0007 corre antes que la 0100 congelada y la 0108 después de la 0100 y de la 0106', async () => {
    const v = (await leerMigraciones(MIGRACIONES, () => false)).map((m) => m.version);
    expect(v.indexOf('0007')).toBeGreaterThan(v.indexOf('0006'));
    expect(v.indexOf('0007')).toBeLessThan(v.indexOf('0100'));
    expect(v.indexOf('0108')).toBeGreaterThan(v.indexOf('0106'));
  });

  it('la 0007 es aditiva y su reversión quita lo que crea; la 0108.down solo borra por id', () => {
    const up = migracion('0007_catalogo_secciones.up.sql');
    expect([...up.matchAll(/^CREATE TABLE (\w+) \(/gm)].map((m) => m[1])).toEqual(['catalogo_secciones']);
    expect(up).toMatch(/ALTER TABLE productos ADD COLUMN seccion_id uuid;/);
    expect(up).toMatch(/ON DELETE SET NULL \(seccion_id\)/);
    expect(up).not.toMatch(/^\s*(BEGIN|COMMIT)\b/im);
    const down = migracion('0007_catalogo_secciones.down.sql');
    expect(down).toMatch(/DROP COLUMN IF EXISTS seccion_id/);
    expect(down).toMatch(/DROP TABLE IF EXISTS catalogo_secciones;/);
    const down0108 = migracion('0108_catalogo_datos_demo.down.sql');
    expect(down0108).not.toMatch(/TRUNCATE/i);
    expect(down0108).toMatch(/WHERE s\.id = md5\(/);
  });
});
