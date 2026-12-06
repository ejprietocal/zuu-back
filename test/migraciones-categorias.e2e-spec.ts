/**
 * Pruebas e2e de las migraciones de la foto de las categorías: 0010 (columna `categorias.imagen` y tabla `categoria_imagenes`) y
 * 0110 (enlaces de demostración). Son solo SQL (no levantan Nest) y usan TRES bases vacías con nombre propio
 * (`<DB_NAME>_mig_<etiqueta>_<pid>`). Cada escenario aplica una lista cerrada: la «base» (todo lo que existía antes de esta
 * entrega: 0001 a 0009 y 0100 a 0109) más las propias, para no depender de las migraciones que otras entregas agreguen.
 *
 *   A · desplegada: la base con demostración y encima la 0010 (CHECK y restricciones de la tabla) y la 0110, que no pisa un
 *       enlace ya puesto; la 0110 se revierte (solo lo suyo) y se vuelve a aplicar; la reversión encadenada pasa por la
 *       0100.down (su TRUNCATE incluye `categoria_imagenes`) y llega hasta quitar la 0010.
 *   B · nueva sin demostración (INCLUIR_DATOS_DEMO=false): la 0010 se aplica y la 0110 se omite.
 *   C · reversión de la 0010 sobre 0001–0009: deja el esquema y las categorías exactamente como estaban.
 *
 *   docker compose up -d && npx vitest run --config ./vitest.config.e2e.ts test/migraciones-categorias.e2e-spec.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { ejecutarMigraciones, esMigracionDeDatosDemo, leerMigraciones } from '../src/database/migrador.js';
import type { DatosFotos } from '../src/database/seeds/fotos-sql.js';
import { crearBaseVacia } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

const BASE = ['0001', '0002', '0003', '0004', '0005', '0006', '0007', '0008', '0009'].concat([
  '0100',
  '0101',
  '0102',
  '0103',
  '0104',
  '0105',
  '0106',
  '0107',
  '0108',
  '0109',
]);
const PROPIAS = ['0010', '0110'];
const version = (archivo: string): string => archivo.slice(0, 4);
const permitidas =
  (lista: string[]) =>
  (archivo: string): boolean =>
    !lista.includes(version(archivo));
const SOLO_BASE = permitidas(BASE);
const HASTA_0010 = permitidas([...BASE, '0010']);
const TODAS = permitidas([...BASE, ...PROPIAS]);
const SIN_DEMO = (a: string): boolean => TODAS(a) || esMigracionDeDatosDemo(a);
const REFERENCIA = permitidas(['0001', '0002', '0003', '0004', '0005', '0006', '0007', '0008', '0009']);
const REFERENCIA_Y_0010 = permitidas(['0001', '0002', '0003', '0004', '0005', '0006', '0007', '0008', '0009', '0010']);

const fotos = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'src', 'database', 'seeds', 'data', 'fotos-demo.json'), 'utf8'),
) as DatosFotos;
/** slug → enlace que pone la 0110. */
const DEMO = Object.fromEntries(Object.entries(fotos.categorias).map(([slug, id]) => [slug, fotos.fuentes[id].url]));
const PROPIO = 'https://zuagro.co/fotos/ganaderia-propia.jpg';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);

const A = await crearBaseVacia('catfotoa');
const B = await crearBaseVacia('catfotob');
const C = await crearBaseVacia('catfotoc');
if (!A || !B || !C) {
  // oxlint-disable-next-line no-console
  console.warn(
    '\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de las migraciones 0010 y 0110.\n',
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
const existe = async (pool: Pool, objeto: string): Promise<boolean> =>
  (await consultar<{ t: string | null }>(pool, 'SELECT to_regclass($1)::text AS t', [objeto]))[0].t !== null;
const tieneColumna = async (pool: Pool): Promise<boolean> =>
  (await contar(
    pool,
    `SELECT count(*) AS n FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'categorias' AND column_name = 'imagen'`,
  )) === 1;
const enlaces = async (pool: Pool): Promise<Record<string, string | null>> =>
  Object.fromEntries(
    (
      await consultar<{ slug: string; imagen: string | null }>(
        pool,
        'SELECT slug, imagen FROM categorias ORDER BY slug',
      )
    ).map((f) => [f.slug, f.imagen]),
  );
const idDe = async (pool: Pool, slug: string): Promise<string> =>
  (await consultar<{ id: string }>(pool, 'SELECT id FROM categorias WHERE slug = $1', [slug]))[0].id;

/** Código de error de PostgreSQL de una sentencia (o `null` si se aceptó). */
async function codigo(pool: Pool, texto: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await consultar(pool, texto, parametros);
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? 'desconocido';
  }
}

/** Todo lo que la 0010 podría tocar: columnas y restricciones de `categorias`, objetos del esquema y las filas. */
async function foto(pool: Pool): Promise<unknown> {
  return {
    columnas: await consultar(
      pool,
      `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'categorias' ORDER BY ordinal_position`,
    ),
    restricciones: await consultar(
      pool,
      `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = 'public.categorias'::regclass OR confrelid = 'public.categorias'::regclass ORDER BY conname`,
    ),
    objetos: await consultar(
      pool,
      `SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' ORDER BY c.relname`,
    ),
    filas: await consultar(
      pool,
      'SELECT id, slug, nombre, descripcion, icono, orden, created_at, updated_at FROM categorias ORDER BY id',
    ),
  };
}

describe.skipIf(!A || !B || !C)('migraciones 0010 y 0110 · foto de las categorías (e2e, bases vacías)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
  });

  describe('A · base desplegada (con demostración) + 0010 + 0110', () => {
    let categoriasAntes: unknown;

    it('antes de la 0010 no existen la columna ni la tabla', async () => {
      await migrar(A!.pool, 'up', SOLO_BASE);
      expect(await versiones(A!.pool)).toEqual([...BASE].sort());
      expect(await tieneColumna(A!.pool)).toBe(false);
      expect(await existe(A!.pool, 'public.categoria_imagenes')).toBe(false);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM categorias')).toBe(7);
      categoriasAntes = await consultar(A!.pool, 'SELECT * FROM categorias ORDER BY id');
    }, 120_000);

    it('la 0010 agrega la columna (NULL) y la tabla vacía sin tocar ninguna categoría', async () => {
      await migrar(A!.pool, 'up', HASTA_0010);
      expect((await versiones(A!.pool)).includes('0010')).toBe(true);
      expect(await tieneColumna(A!.pool)).toBe(true);
      expect(await existe(A!.pool, 'public.categoria_imagenes')).toBe(true);
      expect(await existe(A!.pool, 'public.categoria_imagenes_version_seq')).toBe(true);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM categoria_imagenes')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM categorias WHERE imagen IS NOT NULL')).toBe(0);
      const despues = await consultar<Record<string, unknown>>(A!.pool, 'SELECT * FROM categorias ORDER BY id');
      expect(despues.map(({ imagen: _imagen, ...resto }) => resto)).toEqual(categoriasAntes);
      // Los bytes se guardan fuera de línea y sin comprimir.
      const [almacen] = await consultar<{ attstorage: string }>(
        A!.pool,
        `SELECT attstorage FROM pg_attribute WHERE attrelid = 'public.categoria_imagenes'::regclass AND attname = 'datos'`,
      );
      expect(almacen.attstorage).toBe('e');
    });

    it('CHECK del enlace: solo http/https y hasta 500 caracteres', async () => {
      const poner = (valor: string) =>
        codigo(A!.pool, `UPDATE categorias SET imagen = $1 WHERE slug = 'ganaderia'`, [valor]);
      expect(await poner('ftp://zuagro.co/foto.jpg')).toBe('23514');
      expect(await poner('javascript:alert(1)')).toBe('23514');
      expect(await poner('/api/v1/categorias/ganaderia/imagen?v=1')).toBe('23514');
      expect(await poner(`https://zuagro.co/${'a'.repeat(500 - 'https://zuagro.co/'.length + 1)}`)).toBe('23514');
      expect(await poner(`https://zuagro.co/${'a'.repeat(500 - 'https://zuagro.co/'.length)}`)).toBeNull();
      expect(await poner('http://zuagro.co/foto.jpg')).toBeNull();
      // Un enlace propio que la 0110 no debe pisar.
      expect(await poner(PROPIO)).toBeNull();
    });

    it('la tabla impone tipo, tamaño (1 byte a 2 MB), una foto por categoría, versión de la secuencia y las llaves foráneas', async () => {
      const avicultura = await idDe(A!.pool, 'avicultura');
      const insertar = (categoria: string, tipo: string, datos: Buffer) =>
        codigo(A!.pool, 'INSERT INTO categoria_imagenes (categoria_id, tipo, datos) VALUES ($1, $2, $3)', [
          categoria,
          tipo,
          datos,
        ]);
      expect(await insertar(avicultura, 'image/gif', PNG)).toBe('23514');
      expect(await insertar(avicultura, 'image/svg+xml', PNG)).toBe('23514');
      expect(await insertar(avicultura, 'image/png', Buffer.alloc(0))).toBe('23514');
      expect(await insertar(avicultura, 'image/png', Buffer.alloc(2 * 1024 * 1024 + 1))).toBe('23514');
      expect(await insertar('00000000-0000-4000-8000-000000000000', 'image/png', PNG)).toBe('23503');
      expect(await insertar(avicultura, 'image/png', Buffer.alloc(2 * 1024 * 1024, 1))).toBeNull();
      expect(await insertar(avicultura, 'image/jpeg', PNG)).toBe('23505');

      // La versión sale de la secuencia: una categoría nueva no repite la 1 aunque la anterior se haya borrado.
      const [{ version: primera }] = await consultar<{ version: number }>(
        A!.pool,
        'SELECT version FROM categoria_imagenes WHERE categoria_id = $1',
        [avicultura],
      );
      await consultar(A!.pool, 'DELETE FROM categoria_imagenes WHERE categoria_id = $1', [avicultura]);
      await consultar(
        A!.pool,
        `INSERT INTO categoria_imagenes (categoria_id, tipo, datos) VALUES ($1, 'image/png', $2)`,
        [avicultura, PNG],
      );
      const [{ version: segunda }] = await consultar<{ version: number }>(
        A!.pool,
        'SELECT version FROM categoria_imagenes WHERE categoria_id = $1',
        [avicultura],
      );
      expect(segunda).toBeGreaterThan(primera);

      // Borrar la categoría borra su foto (CASCADE); borrar al administrador deja la foto sin autor (SET NULL).
      const [{ id: temporal }] = await consultar<{ id: string }>(
        A!.pool,
        `INSERT INTO categorias (slug, nombre) VALUES ('temporal', 'Temporal') RETURNING id`,
      );
      const [{ id: usuario }] = await consultar<{ id: string }>(
        A!.pool,
        `INSERT INTO usuarios (nombre, email, telefono, password_hash, municipio_id)
         SELECT 'Admin temporal', 'admin.temporal@prueba.test', '+57 300 000 0000', 'x', id FROM municipios LIMIT 1 RETURNING id`,
      );
      await consultar(
        A!.pool,
        `INSERT INTO categoria_imagenes (categoria_id, tipo, datos, actualizado_por) VALUES ($1, 'image/png', $2, $3)`,
        [temporal, PNG, usuario],
      );
      await consultar(A!.pool, 'DELETE FROM usuarios WHERE id = $1', [usuario]);
      expect(
        await contar(
          A!.pool,
          'SELECT count(*) AS n FROM categoria_imagenes WHERE categoria_id = $1 AND actualizado_por IS NULL',
          [temporal],
        ),
      ).toBe(1);
      await consultar(A!.pool, 'DELETE FROM categorias WHERE id = $1', [temporal]);
      expect(
        await contar(A!.pool, 'SELECT count(*) AS n FROM categoria_imagenes WHERE categoria_id = $1', [temporal]),
      ).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM categoria_imagenes')).toBe(1); // la de avicultura
    });

    it('la 0110 pone el enlace de demostración en las categorías sin enlace y no pisa el propio', async () => {
      await migrar(A!.pool, 'up', TODAS);
      expect((await versiones(A!.pool)).at(-1)).toBe('0110');
      expect(await enlaces(A!.pool)).toEqual({ ...DEMO, ganaderia: PROPIO });
      // La foto subida sigue ahí (tiene prioridad sobre el enlace en la API).
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM categoria_imagenes')).toBe(1);
    });

    it('volver a correr «up» no cambia nada', async () => {
      await migrar(A!.pool, 'up', TODAS);
      expect(await enlaces(A!.pool)).toEqual({ ...DEMO, ganaderia: PROPIO });
    });

    it('revertir la 0110 quita solo sus enlaces exactos (el propio y la foto subida se quedan) y se puede volver a aplicar', async () => {
      // Un enlace de demostración que el administrador cambió después tampoco es «de la 0110».
      await consultar(
        A!.pool,
        `UPDATE categorias SET imagen = 'https://zuagro.co/otra.jpg' WHERE slug = 'piscicultura'`,
      );
      await migrar(A!.pool, 'down', TODAS);
      expect(await versiones(A!.pool)).not.toContain('0110');
      const sinDemo = Object.fromEntries(Object.keys(DEMO).map((slug) => [slug, null]));
      expect(await enlaces(A!.pool)).toEqual({
        ...sinDemo,
        ganaderia: PROPIO,
        piscicultura: 'https://zuagro.co/otra.jpg',
      });
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM categoria_imagenes')).toBe(1);

      await migrar(A!.pool, 'up', TODAS);
      expect(await enlaces(A!.pool)).toEqual({
        ...DEMO,
        ganaderia: PROPIO,
        piscicultura: 'https://zuagro.co/otra.jpg',
      });
    });

    it('la reversión encadenada pasa por la 0100.down (vacía también categoria_imagenes) y quita la 0010', async () => {
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM categoria_imagenes')).toBe(1);
      for (let i = 0; i < 25 && (await versiones(A!.pool)).includes('0010'); i++) await migrar(A!.pool, 'down', TODAS);
      expect(await versiones(A!.pool)).toEqual([
        '0001',
        '0002',
        '0003',
        '0004',
        '0005',
        '0006',
        '0007',
        '0008',
        '0009',
      ]);
      expect(await tieneColumna(A!.pool)).toBe(false);
      expect(await existe(A!.pool, 'public.categoria_imagenes')).toBe(false);
      expect(await existe(A!.pool, 'public.categoria_imagenes_version_seq')).toBe(false);
    }, 120_000);
  });

  describe('B · base nueva sin demostración', () => {
    it('aplica la 0010 y omite la 0110: las 7 categorías de la 0009 quedan sin foto', async () => {
      await migrar(B!.pool, 'up', SIN_DEMO);
      const v = await versiones(B!.pool);
      expect(v).toContain('0010');
      expect(v).not.toContain('0110');
      expect(v).not.toContain('0100');
      expect(await existe(B!.pool, 'public.categoria_imagenes')).toBe(true);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM categorias')).toBe(7);
      expect(Object.values(await enlaces(B!.pool))).toEqual(Array(7).fill(null));
    }, 60_000);

    it('con INCLUIR_DATOS_DEMO=false el migrador real omite la 0110 y aplica la 0010', async () => {
      const antes = process.env.INCLUIR_DATOS_DEMO;
      process.env.INCLUIR_DATOS_DEMO = 'false';
      try {
        const v = (await leerMigraciones()).map((m) => m.version);
        expect(v).toContain('0010');
        expect(v).not.toContain('0110');
      } finally {
        if (antes === undefined) delete process.env.INCLUIR_DATOS_DEMO;
        else process.env.INCLUIR_DATOS_DEMO = antes;
      }
      process.env.INCLUIR_DATOS_DEMO = 'true';
      try {
        expect((await leerMigraciones()).map((m) => m.version)).toContain('0110');
      } finally {
        if (antes === undefined) delete process.env.INCLUIR_DATOS_DEMO;
        else process.env.INCLUIR_DATOS_DEMO = antes;
      }
    });
  });

  describe('C · reversión de la 0010', () => {
    it('deja el esquema y las categorías exactamente como estaban, y se puede volver a aplicar', async () => {
      await migrar(C!.pool, 'up', REFERENCIA);
      const antes = await foto(C!.pool);

      await migrar(C!.pool, 'up', REFERENCIA_Y_0010);
      expect((await versiones(C!.pool)).at(-1)).toBe('0010');
      await consultar(
        C!.pool,
        `INSERT INTO categoria_imagenes (categoria_id, tipo, datos) SELECT id, 'image/png', $1 FROM categorias`,
        [PNG],
      );
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM categoria_imagenes')).toBe(7);

      await migrar(C!.pool, 'down', REFERENCIA_Y_0010);
      expect((await versiones(C!.pool)).at(-1)).toBe('0009');
      expect(await foto(C!.pool)).toEqual(antes);
      expect(await existe(C!.pool, 'public.categoria_imagenes')).toBe(false);
      expect(await existe(C!.pool, 'public.categoria_imagenes_version_seq')).toBe(false);

      await migrar(C!.pool, 'up', REFERENCIA_Y_0010);
      expect(await tieneColumna(C!.pool)).toBe(true);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM categoria_imagenes')).toBe(0);
    }, 60_000);
  });
});
