/**
 * Pruebas e2e de las migraciones del catálogo por tienda: 0007 (tabla `catalogo_secciones` y `productos.seccion_id`) y 0108
 * (secciones de demostración). Son solo SQL (no levantan Nest) y usan TRES bases vacías con nombre propio
 * (`<DB_NAME>_mig_<etiqueta>_<pid>`):
 *
 *   A · desplegada: todo lo de hoy (con la demostración) salvo la 0007 y la 0108; encima se aplica la 0007 (restricciones de
 *       la base) y luego la 0108, que debe asignar exactamente lo que dice `seccionDemoDe` (mismo algoritmo que el mock).
 *   B · nueva sin demostración: la 0007 se aplica y la 0108 se omite (como con INCLUIR_DATOS_DEMO=false).
 *   C · reversión: la 0108 (borra solo lo suyo y se puede volver a aplicar) y la cadena completa hasta la 0007, que pasa por
 *       la 0100.down (su TRUNCATE incluye `catalogo_secciones`).
 *
 * Solo entran las migraciones conocidas por esta prueba (0001 a 0007, 0100 a 0106 y 0108): las de otras entregas tienen sus
 * propias pruebas. El `excluir` es EXPLÍCITO y no depende de `INCLUIR_DATOS_DEMO`.
 *
 *   docker compose up -d && npm run test:e2e -- test/migraciones-catalogo.e2e-spec.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { ejecutarMigraciones } from '../src/database/migrador.js';
import { seccionDemoDe, type DatosCatalogo } from '../src/database/seeds/catalogo-sql.js';
import { crearBaseVacia } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

const datos = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'src', 'database', 'seeds', 'data', 'catalogo-demo.json'), 'utf8'),
) as DatosCatalogo;

const CONOCIDAS = new Set(
  ['0001', '0002', '0003', '0004', '0005', '0006', '0007'].concat([
    '0100',
    '0101',
    '0102',
    '0103',
    '0104',
    '0105',
    '0106',
    '0108',
  ]),
);
const version = (archivo: string): string => archivo.slice(0, 4);
const fuera = (archivo: string): boolean => !CONOCIDAS.has(version(archivo));
const SIN_CATALOGO = (a: string): boolean => fuera(a) || version(a) === '0007' || version(a) === '0108';
const SIN_0108 = (a: string): boolean => fuera(a) || version(a) === '0108';
const TODAS = fuera;
const SIN_DEMO = (a: string): boolean => fuera(a) || /_datos_demo\./.test(a);

const A = await crearBaseVacia('catalogoa');
const B = await crearBaseVacia('catalogob');
const C = await crearBaseVacia('catalogoc');
if (!A || !B || !C) {
  // oxlint-disable-next-line no-console
  console.warn(
    '\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de las migraciones del catálogo.\n',
  );
  await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
}

async function migrar(pool: Pool, orden: 'up' | 'down', excluir: (archivo: string) => boolean): Promise<void> {
  const silencio = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    await ejecutarMigraciones(pool, orden, { excluir });
  } finally {
    silencio.mockRestore();
  }
}

const versiones = async (pool: Pool): Promise<string[]> =>
  (await consultar<{ version: string }>(pool, 'SELECT version FROM schema_migrations ORDER BY version')).map(
    (f) => f.version,
  );

const contar = async (pool: Pool, texto: string, parametros: unknown[] = []): Promise<number> =>
  Number((await consultar<{ n: string }>(pool, texto, parametros))[0].n);

const existeTabla = async (pool: Pool): Promise<boolean> =>
  (await consultar<{ t: string | null }>(pool, `SELECT to_regclass('public.catalogo_secciones')::text AS t`))[0].t !==
  null;

const existeColumna = async (pool: Pool): Promise<boolean> =>
  (await contar(
    pool,
    `SELECT count(*) AS n FROM information_schema.columns WHERE table_name = 'productos' AND column_name = 'seccion_id'`,
  )) === 1;

/** Código de error de PostgreSQL de una sentencia (o `null` si se aceptó). */
async function codigo(pool: Pool, texto: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await consultar(pool, texto, parametros);
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? 'desconocido';
  }
}

/** Sección asignada a cada producto de las tiendas del dataset: `slug|nombre del producto|id → sección`. */
async function asignaciones(pool: Pool): Promise<Map<string, string | null>> {
  const filas = await consultar<{ slug: string; id: string; nombre: string; seccion: string | null }>(
    pool,
    `SELECT a.slug, p.id, p.nombre, s.nombre AS seccion
       FROM productos p JOIN aliados a ON a.id = p.aliado_id LEFT JOIN catalogo_secciones s ON s.id = p.seccion_id
      WHERE a.slug = ANY($1::text[])`,
    [datos.tiendas.map((t) => t.aliado)],
  );
  return new Map(filas.map((f) => [`${f.slug}|${f.nombre}|${f.id}`, f.seccion]));
}

/** Lo que debería quedar según el algoritmo en TypeScript (el mismo que usa el mock del front). */
function esperadas(actuales: Map<string, string | null>): Map<string, string | null> {
  const tiendas = new Map(datos.tiendas.map((t) => [t.aliado, t]));
  return new Map(
    [...actuales.keys()].map((clave) => {
      const [slug, nombre] = clave.split('|');
      return [clave, seccionDemoDe(nombre, tiendas.get(slug)!)];
    }),
  );
}

describe.skipIf(!A || !B || !C)('migraciones 0007 y 0108 · catálogo por tienda (e2e, bases vacías)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
  });

  describe('A · base desplegada hoy + 0007 + 0108', () => {
    let productosAntes = 0;

    it('antes de migrar no existen la tabla ni la columna', async () => {
      await migrar(A!.pool, 'up', SIN_CATALOGO);
      expect(await versiones(A!.pool)).not.toContain('0007');
      expect(await existeTabla(A!.pool)).toBe(false);
      expect(await existeColumna(A!.pool)).toBe(false);
      productosAntes = await contar(A!.pool, 'SELECT count(*) AS n FROM productos');
      expect(productosAntes).toBeGreaterThan(1_000);
    }, 120_000);

    it('la 0007 crea la tabla y la columna sin tocar ningún producto', async () => {
      await migrar(A!.pool, 'up', SIN_0108);
      expect(await versiones(A!.pool)).toContain('0007');
      expect(await existeTabla(A!.pool)).toBe(true);
      expect(await existeColumna(A!.pool)).toBe(true);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM productos')).toBe(productosAntes);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM productos WHERE seccion_id IS NOT NULL')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM catalogo_secciones')).toBe(0);
    });

    it('la base impone el nombre (recortado, 2 a 40), único por tienda sin mayúsculas y la sección de la misma tienda', async () => {
      const [san] = await consultar<{ id: string }>(A!.pool, `SELECT id FROM aliados WHERE slug = 'san-isidro'`);
      const [rio] = await consultar<{ id: string }>(A!.pool, `SELECT id FROM aliados WHERE slug = 'rio-bravo'`);
      const insertar = (aliado: string, nombre: string) =>
        codigo(A!.pool, 'INSERT INTO catalogo_secciones (aliado_id, nombre) VALUES ($1, $2)', [aliado, nombre]);
      expect(await insertar(san.id, 'Prueba')).toBeNull();
      expect(await insertar(san.id, 'PRUEBA')).toBe('23505');
      expect(await insertar(rio.id, 'Prueba')).toBeNull();
      expect(await insertar(san.id, 'A')).toBe('23514');
      expect(await insertar(san.id, ' Con espacios')).toBe('23514');
      expect(await insertar(san.id, 'x'.repeat(41))).toBe('23514');

      const [seccionRio] = await consultar<{ id: string }>(
        A!.pool,
        `SELECT id FROM catalogo_secciones WHERE aliado_id = $1`,
        [rio.id],
      );
      const [seccionSan] = await consultar<{ id: string }>(
        A!.pool,
        `SELECT id FROM catalogo_secciones WHERE aliado_id = $1`,
        [san.id],
      );
      const [producto] = await consultar<{ id: string }>(
        A!.pool,
        `SELECT id FROM productos WHERE aliado_id = $1 LIMIT 1`,
        [san.id],
      );
      expect(
        await codigo(A!.pool, 'UPDATE productos SET seccion_id = $1 WHERE id = $2', [seccionRio.id, producto.id]),
      ).toBe('23503');
      expect(
        await codigo(A!.pool, 'UPDATE productos SET seccion_id = $1 WHERE id = $2', [seccionSan.id, producto.id]),
      ).toBeNull();

      // Borrar la sección deja el producto sin sección (no lo borra) y el trigger de updated_at existe.
      await consultar(A!.pool, `UPDATE catalogo_secciones SET orden = 3 WHERE id = $1`, [seccionSan.id]);
      expect(
        await contar(
          A!.pool,
          `SELECT count(*) AS n FROM catalogo_secciones WHERE id = $1 AND updated_at > created_at`,
          [seccionSan.id],
        ),
      ).toBe(1);
      await consultar(A!.pool, 'DELETE FROM catalogo_secciones WHERE aliado_id = ANY($1::uuid[])', [[san.id, rio.id]]);
      expect(
        await contar(A!.pool, 'SELECT count(*) AS n FROM productos WHERE id = $1 AND seccion_id IS NULL', [
          producto.id,
        ]),
      ).toBe(1);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM productos')).toBe(productosAntes);
    });

    it('la 0108 crea las 30 secciones de demostración y asigna igual que el algoritmo del mock', async () => {
      await migrar(A!.pool, 'up', TODAS);
      expect(await versiones(A!.pool)).toContain('0108');
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM catalogo_secciones')).toBe(30);
      const actuales = await asignaciones(A!.pool);
      expect(actuales.size).toBeGreaterThan(400);
      expect(Object.fromEntries(actuales)).toEqual(Object.fromEntries(esperadas(actuales)));
      // Hay productos en secciones y otros sin sección («Otros productos»).
      const asignados = [...actuales.values()].filter((s) => s !== null).length;
      expect(asignados).toBeGreaterThan(300);
      expect(actuales.size - asignados).toBeGreaterThan(20);
      // Las tiendas que no están en el dataset quedan intactas.
      expect(
        await contar(
          A!.pool,
          `SELECT count(*) AS n FROM productos p JOIN aliados a ON a.id = p.aliado_id
            WHERE p.seccion_id IS NOT NULL AND NOT (a.slug = ANY($1::text[]))`,
          [datos.tiendas.map((t) => t.aliado)],
        ),
      ).toBe(0);
      const [orden] = await consultar<{ nombres: string[] }>(
        A!.pool,
        `SELECT array_agg(s.nombre ORDER BY s.orden) AS nombres FROM catalogo_secciones s JOIN aliados a ON a.id = s.aliado_id
          WHERE a.slug = 'san-isidro'`,
      );
      expect(orden.nombres).toEqual([
        'Huevos',
        'Concentrados',
        'Pollitas y pollos',
        'Sanidad',
        'Empaques',
        'Equipos de galpón',
      ]);
    });

    it('volver a correr «up» no hace nada', async () => {
      await migrar(A!.pool, 'up', TODAS);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM catalogo_secciones')).toBe(30);
    });
  });

  describe('B · base nueva sin demostración', () => {
    it('aplica la 0007, omite la 0108 y no hay secciones', async () => {
      await migrar(B!.pool, 'up', SIN_DEMO);
      const v = await versiones(B!.pool);
      expect(v).toContain('0007');
      expect(v).not.toContain('0108');
      expect(v).not.toContain('0100');
      expect(await existeTabla(B!.pool)).toBe(true);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM catalogo_secciones')).toBe(0);
    }, 60_000);
  });

  describe('C · reversión', () => {
    it('revertir la 0108 borra solo sus secciones (los productos quedan sin sección) y se puede volver a aplicar', async () => {
      await migrar(C!.pool, 'up', TODAS);
      const [san] = await consultar<{ id: string }>(C!.pool, `SELECT id FROM aliados WHERE slug = 'san-isidro'`);
      // Una sección que creó la tienda (no es de la demostración) sobrevive a la reversión.
      await consultar(C!.pool, `INSERT INTO catalogo_secciones (aliado_id, nombre, orden) VALUES ($1, 'Mía', 9)`, [
        san.id,
      ]);
      const productos = await contar(C!.pool, 'SELECT count(*) AS n FROM productos');
      const antes = await asignaciones(C!.pool);

      await migrar(C!.pool, 'down', TODAS);
      expect(await versiones(C!.pool)).not.toContain('0108');
      expect(await consultar(C!.pool, 'SELECT nombre FROM catalogo_secciones')).toEqual([{ nombre: 'Mía' }]);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM productos WHERE seccion_id IS NOT NULL')).toBe(0);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM productos')).toBe(productos);

      await migrar(C!.pool, 'up', TODAS);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM catalogo_secciones')).toBe(31);
      expect(Object.fromEntries(await asignaciones(C!.pool))).toEqual(Object.fromEntries(antes));
    }, 120_000);

    it('la reversión encadenada llega hasta la 0007 (la 0100.down vacía también las secciones) y quita la tabla', async () => {
      for (let i = 0; i < 20 && (await versiones(C!.pool)).includes('0007'); i++) await migrar(C!.pool, 'down', TODAS);
      expect(await versiones(C!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0006']);
      expect(await existeTabla(C!.pool)).toBe(false);
      expect(await existeColumna(C!.pool)).toBe(false);

      await migrar(C!.pool, 'up', SIN_DEMO);
      expect(await existeTabla(C!.pool)).toBe(true);
      expect(await existeColumna(C!.pool)).toBe(true);
    }, 120_000);
  });
});
