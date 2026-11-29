/**
 * Pruebas e2e de las migraciones de la puesta en marcha: 0009_datos_referencia (departamentos, municipios y categorías sin
 * demostración) y 0107_marca_zu_agro (la marca en los textos guardados). Son solo SQL (no levantan Nest) y usan CUATRO bases
 * vacías con nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`):
 *
 *   A · desplegada hoy: 0001–0006 y 0100–0106 con la demostración (lo que tiene Easypanel); encima se aplican la 0009 y la
 *       0107 (en ese orden, porque el migrador aplica las pendientes por número). Se revierte y se vuelve a subir la 0107.
 *   B · nueva con demostración: todas en orden de archivo. La 0009 corre ANTES que la 0100, que inserta las mismas filas con
 *       ON CONFLICT DO NOTHING: no falla y el resto de la demostración queda idéntico al de A.
 *   C · nueva sin demostración (INCLUIR_DATOS_DEMO=false): queda lista para operar (geografía, categorías, roles,
 *       configuración de membresías) y el juego pequeño de `npm run seed` se siembra encima sin chocar.
 *   D · reversión de la 0009: 0001–0006 y 0009. La llave foránea impide borrar un municipio en uso; sin nada que lo use, la
 *       reversión deja las tablas vacías y la 0009 se puede volver a aplicar.
 *
 * El `excluir` es EXPLÍCITO (lista de permitidas): no depende de `INCLUIR_DATOS_DEMO` ni de las migraciones que agregan otros
 * equipos (0007, 0008, 0010, 0108…), que tienen sus propias pruebas.
 *
 *   docker compose up -d && npm run test:e2e
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { ejecutarMigraciones, esMigracionDeDatosDemo } from '../src/database/migrador.js';
import { sembrar } from '../src/database/seeds/seed-runner.js';
import { crearBaseVacia } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

const DESPLEGADAS = [
  '0001',
  '0002',
  '0003',
  '0004',
  '0005',
  '0006',
  '0100',
  '0101',
  '0102',
  '0103',
  '0104',
  '0105',
  '0106',
];
const DEL_LANZAMIENTO = ['0009', '0107'];
const permitidas = (versiones: string[]) => {
  const conjunto = new Set(versiones);
  return (archivo: string): boolean => !conjunto.has(archivo.slice(0, 4));
};
const HOY = permitidas(DESPLEGADAS);
const CON_LANZAMIENTO = permitidas([...DESPLEGADAS, ...DEL_LANZAMIENTO]);
const SIN_DEMO = (a: string): boolean => CON_LANZAMIENTO(a) || esMigracionDeDatosDemo(a);
const SOLO_REFERENCIA = permitidas(['0001', '0002', '0003', '0004', '0005', '0006', '0009']);

const ORDEN_CON_LANZAMIENTO = [...DESPLEGADAS, ...DEL_LANZAMIENTO].sort();
const ORDEN_SIN_DEMO = ['0001', '0002', '0003', '0004', '0005', '0006', '0009', '0103', '0105', '0107'];

const ADMIN_ANTES = 'Equipo de Zu-Agroo: aprueba aliados y audita operaciones.';
const ADMIN_DESPUES = 'Equipo de Zu Agro: aprueba aliados y audita operaciones.';
const PLAN_ANTES = 'Presencia básica en Zu-Agroo: tu perfil visible y contacto directo con compradores.';
const PLAN_DESPUES = 'Presencia básica en Zu Agro: tu perfil visible y contacto directo con compradores.';
const TABLA_ANTES =
  'Establecimiento rural de Zu-Agroo Experiencias. Visible al público solo si estado = publicado (y completo: invariante I1 del servicio).';
const VERIFICADO_ANTES = 'Información validada por Zu-Agroo. NO equivale a una certificación oficial.';

/** Columnas que recorre la 0107 (las mismas de su `.up.sql`). */
const COLUMNAS_0107 = [
  ...(
    /FROM \(VALUES([\s\S]*?)\) AS v\(tabla, columna\)/.exec(
      readFileSync(
        join(import.meta.dirname, '..', 'src', 'database', 'migrations', '0107_marca_zu_agro.up.sql'),
        'utf8',
      ),
    )?.[1] ?? ''
  ).matchAll(/\('(\w+)',\s+'(\w+)'\)/g),
].map((m) => ({ tabla: m[1], columna: m[2] }));
if (COLUMNAS_0107.length !== 15)
  throw new Error(`La 0107 debería recorrer 15 columnas y se leyeron ${COLUMNAS_0107.length}.`);

const A = await crearBaseVacia('lanzdesplegada');
const B = await crearBaseVacia('lanznueva');
const C = await crearBaseVacia('lanzsindemo');
const D = await crearBaseVacia('lanzreferencia');
if (!A || !B || !C || !D) {
  // oxlint-disable-next-line no-console
  console.warn(
    '\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de las migraciones 0009 y 0107.\n',
  );
  await Promise.all([A?.destruir(), B?.destruir(), C?.destruir(), D?.destruir()]);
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

const conteos = async (pool: Pool, tablas: string[]): Promise<Record<string, number>> =>
  Object.fromEntries(
    await Promise.all(tablas.map(async (t) => [t, await contar(pool, `SELECT count(*) AS n FROM ${t}`)] as const)),
  );

const REFERENCIA = ['departamentos', 'municipios', 'categorias'];
const NEGOCIO = [
  'usuarios',
  'usuarios_roles',
  'aliados',
  'productos',
  'pedidos',
  'pedido_eventos',
  'calificaciones',
  'profesionales',
  'establecimientos',
  'experiencias',
  'membresia_planes',
  'membresias',
];

/** Huella de cada tabla de referencia: todas sus columnas, fila por fila (id, textos, coordenadas y fechas). */
const huellas = async (pool: Pool): Promise<Record<string, string>> =>
  Object.fromEntries(
    await Promise.all(
      REFERENCIA.map(
        async (t) =>
          [
            t,
            (
              await consultar<{ h: string }>(
                pool,
                `SELECT md5(string_agg(x::text, '|' ORDER BY x.id)) AS h FROM ${t} x`,
              )
            )[0].h,
          ] as const,
      ),
    ),
  );

/** Filas que todavía dicen «Zu-Agroo» en las columnas de la 0107 que existan en esta base. */
async function conMarcaVieja(pool: Pool): Promise<number> {
  let total = 0;
  for (const { tabla, columna } of COLUMNAS_0107) {
    const existe = await contar(
      pool,
      `SELECT count(*) AS n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
      [tabla, columna],
    );
    if (existe)
      total += await contar(pool, `SELECT count(*) AS n FROM ${tabla} WHERE strpos(${columna}, 'Zu-Agroo') > 0`);
  }
  return total;
}

const descripcionRol = async (pool: Pool, codigo: string): Promise<string> =>
  (await consultar<{ d: string }>(pool, 'SELECT descripcion AS d FROM roles WHERE codigo = $1', [codigo]))[0].d;

const descripcionPlan = async (pool: Pool, codigo: string): Promise<string> =>
  (await consultar<{ d: string }>(pool, 'SELECT descripcion AS d FROM membresia_planes WHERE codigo = $1', [codigo]))[0]
    .d;

const motivosSuspension = async (pool: Pool): Promise<string[]> =>
  (
    await consultar<{ m: string }>(
      pool,
      `SELECT motivo_suspension AS m FROM establecimientos WHERE motivo_suspension IS NOT NULL ORDER BY slug`,
    )
  ).map((f) => f.m);

const comentarios = async (pool: Pool): Promise<{ tabla: string; verificado: string }> =>
  (
    await consultar<{ tabla: string; verificado: string }>(
      pool,
      `SELECT obj_description('establecimientos'::regclass, 'pg_class') AS tabla,
              col_description('establecimientos'::regclass,
                              (SELECT attnum FROM pg_attribute WHERE attrelid = 'establecimientos'::regclass AND attname = 'verificado')) AS verificado`,
    )
  )[0];

/** Correos con el dominio de la demostración: la 0107 no debe tocarlos. */
const correosDemo = async (pool: Pool): Promise<number> =>
  contar(pool, `SELECT count(*) AS n FROM usuarios WHERE email LIKE '%zuagroo.test'`);

describe.skipIf(!A || !B || !C || !D)('migraciones 0009 y 0107 · puesta en marcha (e2e, bases vacías)', () => {
  let huellasDeReferencia: Record<string, string>;
  let negocioDesplegada: Record<string, number>;

  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir(), D?.destruir()]);
  });

  describe('A · base desplegada hoy (0001–0006 y 0100–0106 con demostración) + 0009 y 0107', () => {
    let correos = 0;

    beforeAll(async () => {
      await migrar(A!.pool, 'up', HOY);
    }, 180_000);

    it('punto de partida: la demostración con la geografía de la 0100 y la marca vieja en sus textos', async () => {
      expect(await versiones(A!.pool)).toEqual(DESPLEGADAS);
      expect(await conteos(A!.pool, REFERENCIA)).toEqual({ departamentos: 23, municipios: 153, categorias: 7 });
      expect(await descripcionRol(A!.pool, 'admin')).toBe(ADMIN_ANTES);
      expect(await descripcionPlan(A!.pool, 'esencial')).toBe(PLAN_ANTES);
      expect((await motivosSuspension(A!.pool)).filter((m) => m.includes('Zu-Agroo'))).toHaveLength(1);
      expect(await comentarios(A!.pool)).toEqual({ tabla: TABLA_ANTES, verificado: VERIFICADO_ANTES });
      expect(await conMarcaVieja(A!.pool)).toBe(3);
      huellasDeReferencia = await huellas(A!.pool);
      negocioDesplegada = await conteos(A!.pool, NEGOCIO);
      correos = await correosDemo(A!.pool);
      expect(negocioDesplegada.usuarios).toBe(134);
      expect(correos).toBeGreaterThan(100);
    });

    it('la 0009 no cambia nada (las filas ya estaban) y la 0107 deja «Zu Agro» en los textos y los comentarios', async () => {
      await migrar(A!.pool, 'up', CON_LANZAMIENTO);
      expect(await versiones(A!.pool)).toEqual(ORDEN_CON_LANZAMIENTO);
      expect(await huellas(A!.pool)).toEqual(huellasDeReferencia);
      expect(await conteos(A!.pool, NEGOCIO)).toEqual(negocioDesplegada);
      expect(await conMarcaVieja(A!.pool)).toBe(0);
      expect(await descripcionRol(A!.pool, 'admin')).toBe(ADMIN_DESPUES);
      expect(await descripcionPlan(A!.pool, 'esencial')).toBe(PLAN_DESPUES);
      expect(await motivosSuspension(A!.pool)).toContain(
        'Se recibieron reportes de cobros distintos a los publicados. Se suspende mientras el establecimiento aclara sus tarifas con Zu Agro.',
      );
      expect(await comentarios(A!.pool)).toEqual({
        tabla: TABLA_ANTES.replace('Zu-Agroo', 'Zu Agro'),
        verificado: VERIFICADO_ANTES.replace('Zu-Agroo', 'Zu Agro'),
      });
      // ni correos ni nombres propios
      expect(await correosDemo(A!.pool)).toBe(correos);
    });

    it('volver a ejecutar el SQL de la 0107 no toca ninguna fila (ni su updated_at)', async () => {
      const antes = await consultar(A!.pool, `SELECT updated_at::text FROM membresia_planes ORDER BY id`);
      const sql = readFileSync(
        join(import.meta.dirname, '..', 'src', 'database', 'migrations', '0107_marca_zu_agro.up.sql'),
        'utf8',
      );
      await A!.pool.query(sql);
      expect(await consultar(A!.pool, `SELECT updated_at::text FROM membresia_planes ORDER BY id`)).toEqual(antes);
      expect(await descripcionRol(A!.pool, 'admin')).toBe(ADMIN_DESPUES);
    });

    it('revertir la 0107 devuelve los textos y comentarios originales; subirla otra vez los corrige de nuevo', async () => {
      await migrar(A!.pool, 'down', CON_LANZAMIENTO);
      expect(await versiones(A!.pool)).toEqual(ORDEN_CON_LANZAMIENTO.filter((v) => v !== '0107'));
      expect(await descripcionRol(A!.pool, 'admin')).toBe(ADMIN_ANTES);
      expect(await descripcionPlan(A!.pool, 'esencial')).toBe(PLAN_ANTES);
      expect(await comentarios(A!.pool)).toEqual({ tabla: TABLA_ANTES, verificado: VERIFICADO_ANTES });
      expect(await conMarcaVieja(A!.pool)).toBe(3);
      expect(await correosDemo(A!.pool)).toBe(correos);

      await migrar(A!.pool, 'up', CON_LANZAMIENTO);
      expect(await versiones(A!.pool)).toEqual(ORDEN_CON_LANZAMIENTO);
      expect(await conMarcaVieja(A!.pool)).toBe(0);
      expect(await descripcionRol(A!.pool, 'admin')).toBe(ADMIN_DESPUES);
    });

    it('la reversión no confunde palabras que solo empiezan igual («Zu Agroindustria»)', async () => {
      await A!.pool.query(
        `UPDATE categorias SET descripcion = 'Prueba Zu Agroindustria y Zu Agro.' WHERE slug = 'agroindustria'`,
      );
      await migrar(A!.pool, 'down', CON_LANZAMIENTO);
      const [{ d }] = await consultar<{ d: string }>(
        A!.pool,
        `SELECT descripcion AS d FROM categorias WHERE slug = 'agroindustria'`,
      );
      expect(d).toBe('Prueba Zu Agroindustria y Zu-Agroo.');
      await migrar(A!.pool, 'up', CON_LANZAMIENTO);
      const [{ d: otraVez }] = await consultar<{ d: string }>(
        A!.pool,
        `SELECT descripcion AS d FROM categorias WHERE slug = 'agroindustria'`,
      );
      expect(otraVez).toBe('Prueba Zu Agroindustria y Zu Agro.');
    });
  });

  describe('B · base nueva con demostración (todas en orden de archivo)', () => {
    beforeAll(async () => {
      await migrar(B!.pool, 'up', CON_LANZAMIENTO);
    }, 180_000);

    it('la 0009 corre antes que la 0100 y la 0100 no falla por las filas repetidas', async () => {
      const v = await versiones(B!.pool);
      expect(v).toEqual(ORDEN_CON_LANZAMIENTO);
      const enOrden = await consultar<{ version: string }>(
        B!.pool,
        'SELECT version FROM schema_migrations ORDER BY aplicada_en, version',
      );
      const aplicadas = enOrden.map((f) => f.version);
      expect(aplicadas.indexOf('0009')).toBeLessThan(aplicadas.indexOf('0100'));
      expect(aplicadas.at(-1)).toBe('0107');
    });

    it('deja la misma geografía y la misma demostración que la base desplegada, ya con la marca nueva', async () => {
      expect(await huellas(B!.pool)).toEqual(huellasDeReferencia);
      expect(await conteos(B!.pool, NEGOCIO)).toEqual(negocioDesplegada);
      expect(await conMarcaVieja(B!.pool)).toBe(0);
      expect(await descripcionRol(B!.pool, 'admin')).toBe(ADMIN_DESPUES);
      expect(await descripcionPlan(B!.pool, 'esencial')).toBe(PLAN_DESPUES);
    });
  });

  describe('C · base nueva sin demostración (INCLUIR_DATOS_DEMO=false)', () => {
    beforeAll(async () => {
      await migrar(C!.pool, 'up', SIN_DEMO);
    }, 120_000);

    it('trae lo necesario para operar: geografía, categorías, roles, permisos y la configuración de membresías', async () => {
      expect(await versiones(C!.pool)).toEqual(ORDEN_SIN_DEMO);
      expect(await huellas(C!.pool)).toEqual(huellasDeReferencia);
      expect(await conteos(C!.pool, REFERENCIA)).toEqual({ departamentos: 23, municipios: 153, categorias: 7 });
      expect(
        (await consultar<{ codigo: string }>(C!.pool, 'SELECT codigo FROM roles ORDER BY codigo')).map((r) => r.codigo),
      ).toEqual(['admin', 'anfitrion', 'comprador', 'profesional', 'transportador', 'vendedor']);
      expect(await descripcionRol(C!.pool, 'admin')).toBe(ADMIN_DESPUES);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM roles_permisos')).toBeGreaterThan(10);
      expect(
        await consultar(C!.pool, 'SELECT precio_minimo, precio_maximo, exigir_membresia FROM membresia_config'),
      ).toEqual([{ precio_minimo: 19900, precio_maximo: 39900, exigir_membresia: true }]);
      expect(await contar(C!.pool, `SELECT count(*) AS n FROM municipios WHERE codigo_dane = '11001'`)).toBe(1);
    });

    it('sin un solo dato de demostración: ni usuarios, ni tiendas, ni planes (los crea el administrador desde el panel)', async () => {
      const vacias = await conteos(C!.pool, NEGOCIO);
      expect(Object.values(vacias).every((n) => n === 0)).toBe(true);
      expect(await conMarcaVieja(C!.pool)).toBe(0);
    });

    it('el juego pequeño de `npm run seed` se siembra encima sin choques (mismos id) y es idempotente', async () => {
      const silencio = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      try {
        await sembrar(C!.pool, 4);
        await sembrar(C!.pool, 4);
      } finally {
        silencio.mockRestore();
      }
      expect(await conteos(C!.pool, REFERENCIA)).toEqual({ departamentos: 23, municipios: 153, categorias: 7 });
      expect(await huellas(C!.pool).then((h) => h.departamentos)).toBe(huellasDeReferencia.departamentos);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM usuarios')).toBe(13);
    }, 60_000);
  });

  describe('D · reversión de la 0009 (0001–0006 y 0009)', () => {
    beforeAll(async () => {
      await migrar(D!.pool, 'up', SOLO_REFERENCIA);
    }, 120_000);

    it('con un municipio en uso la reversión se detiene y no borra nada', async () => {
      expect(await versiones(D!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0006', '0009']);
      await D!.pool.query(
        `INSERT INTO usuarios (nombre, email, password_hash, municipio_id)
         SELECT 'Persona de prueba', 'persona@prueba.test', 'hash-de-prueba', id FROM municipios WHERE codigo_dane = '05001'`,
      );
      await expect(migrar(D!.pool, 'down', SOLO_REFERENCIA)).rejects.toMatchObject({ code: '23503' });
      expect(await versiones(D!.pool)).toContain('0009');
      expect(await conteos(D!.pool, REFERENCIA)).toEqual({ departamentos: 23, municipios: 153, categorias: 7 });
    });

    it('sin nada que la use, la reversión deja las tablas vacías y la 0009 se puede volver a aplicar', async () => {
      await D!.pool.query(`DELETE FROM usuarios WHERE email = 'persona@prueba.test'`);
      await migrar(D!.pool, 'down', SOLO_REFERENCIA);
      expect(await versiones(D!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0006']);
      expect(await conteos(D!.pool, REFERENCIA)).toEqual({ departamentos: 0, municipios: 0, categorias: 0 });
      await migrar(D!.pool, 'up', SOLO_REFERENCIA);
      expect(await huellas(D!.pool)).toEqual(huellasDeReferencia);
    });
  });
});
