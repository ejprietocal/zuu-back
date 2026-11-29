/**
 * Pruebas e2e de las migraciones de Transporte: 0008 (esquema) y 0109 (datos de demostración). Son solo SQL (no levantan Nest)
 * y usan TRES bases vacías con nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`). Para no depender de las migraciones que otras
 * entregas agreguen en paralelo, cada escenario aplica una lista cerrada: la «base» (0001 a 0006 y 0100 a 0106, lo que ya está
 * desplegado) más las de transporte.
 *
 *   A · desplegada: la base con demostración (5 transportadores de la 0100 sin perfil público) y encima 0008 y 0109;
 *       la 0109 se revierte (solo lo suyo) y se vuelve a aplicar.
 *   B · nueva con demostración: la 0008 corre ANTES que la 0100 (el trigger pone los slugs) y la 0109 después; la reversión
 *       de la 0100 sigue funcionando con las tablas nuevas.
 *   C · nueva sin demostración (INCLUIR_DATOS_DEMO=false), hasta la 0008: la 0109 se omite; CHECK, trigger de slug y reversión
 *       de la 0008.
 *
 *   docker compose up -d && npx vitest run --config ./vitest.config.e2e.ts test/migraciones-transporte.e2e-spec.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { ejecutarMigraciones, esMigracionDeDatosDemo } from '../src/database/migrador.js';
import { SQL_VISIBLE } from '../src/modules/transporte/transporte.sql.js';
import { crearBaseVacia } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

const BASE = ['0001', '0002', '0003', '0004', '0005', '0006', '0100', '0101', '0102', '0103', '0104', '0105', '0106'];
const PROPIAS = ['0008', '0109'];
const version = (archivo: string): string => archivo.slice(0, 4);
const SOLO_BASE = (a: string): boolean => !BASE.includes(version(a));
const BASE_Y_TRANSPORTE = (a: string): boolean => !BASE.includes(version(a)) && !PROPIAS.includes(version(a));
/** Esquema hasta la 0006 más la 0008 (sin la 0103 ni la 0105, para que la 0008 sea la última y `down` la revierta). */
const HASTA_0008 = (a: string): boolean =>
  esMigracionDeDatosDemo(a) || !['0001', '0002', '0003', '0004', '0005', '0006', '0008'].includes(version(a));

const A = await crearBaseVacia('transpdesplegada');
const B = await crearBaseVacia('transpnueva');
const C = await crearBaseVacia('transpsindemo');
if (!A || !B || !C) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de las migraciones de transporte.\n');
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
  (await consultar<{ version: string }>(pool, 'SELECT version FROM schema_migrations ORDER BY version')).map((f) => f.version);
const contar = async (pool: Pool, texto: string, parametros: unknown[] = []): Promise<number> =>
  Number((await consultar<{ n: string }>(pool, texto, parametros))[0].n);
const slugs = async (pool: Pool): Promise<string[]> =>
  (await consultar<{ slug: string }>(pool, 'SELECT slug FROM transportadores ORDER BY slug')).map((f) => f.slug);
/** Slugs de lo que hoy sale en el directorio (misma condición que usa la API). */
const visibles = async (pool: Pool): Promise<string[]> =>
  (
    await consultar<{ slug: string }>(
      pool,
      `SELECT t.slug FROM transportadores t JOIN usuarios u ON u.id = t.usuario_id WHERE ${SQL_VISIBLE} ORDER BY t.slug`,
    )
  ).map((f) => f.slug);

const SLUGS_DEMO = ['carga-pacifico', 'fletes-huila', 'fletes-sabana', 'transportes-agudelo', 'transportes-llanos'];
/** Con la membresía exigida: Agudelo (premium), Llanos (esencial) y Pacífico (visible); Sabana solo la pidió y Huila no tiene. */
const VISIBLES_DEMO = ['carga-pacifico', 'transportes-agudelo', 'transportes-llanos'];

async function comprobarDemo(pool: Pool): Promise<void> {
  expect(await slugs(pool)).toEqual(SLUGS_DEMO);
  expect(await contar(pool, 'SELECT count(*) AS n FROM transportadores WHERE vehiculo IS NULL')).toBe(0);
  expect(await contar(pool, 'SELECT count(*) AS n FROM transportador_zonas')).toBe(26);
  expect(await contar(pool, 'SELECT count(*) AS n FROM flete_solicitudes')).toBe(9);
  expect(await contar(pool, `SELECT count(*) AS n FROM flete_solicitudes WHERE estado = 'nueva' AND fecha < (now() AT TIME ZONE 'America/Bogota')::date`)).toBe(0);
  expect(await contar(pool, 'SELECT count(*) AS n FROM transportadores WHERE verificado')).toBe(2);
  expect(await visibles(pool)).toEqual(VISIBLES_DEMO);
}

describe.skipIf(!A || !B || !C)('migraciones de Transporte (0008 y 0109, e2e, bases vacías)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
  });

  describe('A · base desplegada (con la 0100) + 0008 y 0109', () => {
    it('antes de la 0008 los transportadores de la 0100 no tienen perfil público', async () => {
      await migrar(A!.pool, 'up', SOLO_BASE);
      expect(await versiones(A!.pool)).toEqual(BASE);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM transportadores')).toBe(5);
      expect(await contar(A!.pool, `SELECT count(*) AS n FROM information_schema.columns WHERE table_name = 'transportadores' AND column_name = 'slug'`)).toBe(0);
    });

    it('la 0008 rellena el slug de los existentes y la 0109 completa perfiles, zonas y solicitudes', async () => {
      await migrar(A!.pool, 'up', BASE_Y_TRANSPORTE);
      expect(await versiones(A!.pool)).toEqual([...BASE, ...PROPIAS].sort());
      await comprobarDemo(A!.pool);
    });

    it('volver a correr «up» no cambia nada', async () => {
      await migrar(A!.pool, 'up', BASE_Y_TRANSPORTE);
      await comprobarDemo(A!.pool);
    });

    it('revertir la 0109 deja solo lo que no era suyo; al aplicarla de nuevo queda igual y no pisa un perfil editado', async () => {
      // Un transportador real agrega su propia zona y otro edita su perfil antes de revertir.
      await consultar(
        A!.pool,
        `INSERT INTO transportador_zonas (transportador_id, departamento_id) SELECT id, '41317602-78a7-50f0-9104-00a5e7364728' FROM transportadores WHERE slug = 'fletes-huila'`,
      );
      await migrar(A!.pool, 'down', BASE_Y_TRANSPORTE);
      expect((await versiones(A!.pool)).at(-1)).toBe('0106');
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM flete_solicitudes')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM transportador_zonas')).toBe(1); // la propia se queda
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM transportadores WHERE vehiculo IS NOT NULL OR verificado')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM transportadores')).toBe(5);
      expect(await slugs(A!.pool)).toEqual(SLUGS_DEMO);

      await consultar(A!.pool, `UPDATE transportadores SET vehiculo = 'tractomula', descripcion = 'Perfil editado por el dueño antes de la demostración.' WHERE slug = 'carga-pacifico'`);
      await migrar(A!.pool, 'up', BASE_Y_TRANSPORTE);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM flete_solicitudes')).toBe(9);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM transportador_zonas')).toBe(27);
      const [pacifico] = await consultar<{ vehiculo: string; descripcion: string }>(
        A!.pool,
        `SELECT vehiculo, descripcion FROM transportadores WHERE slug = 'carga-pacifico'`,
      );
      expect(pacifico).toEqual({ vehiculo: 'tractomula', descripcion: 'Perfil editado por el dueño antes de la demostración.' });
    });
  });

  describe('B · base nueva con demostración', () => {
    it('aplica la 0008 antes de la 0100 (el trigger pone los slugs) y la 0109 después', async () => {
      await migrar(B!.pool, 'up', BASE_Y_TRANSPORTE);
      const v = await versiones(B!.pool);
      expect(v.indexOf('0008')).toBeLessThan(v.indexOf('0100'));
      expect(v.at(-1)).toBe('0109');
      await comprobarDemo(B!.pool);
    });

    it('la reversión de la 0100 (TRUNCATE de las tablas de negocio) sigue funcionando con las tablas nuevas', async () => {
      const down0100 = readFileSync(join(import.meta.dirname, '..', 'src', 'database', 'migrations', '0100_datos_demo.down.sql'), 'utf8');
      const cliente = await B!.pool.connect();
      try {
        await cliente.query('BEGIN');
        await cliente.query(down0100);
        const { rows } = await cliente.query<{ t: number; z: number; s: number }>(
          'SELECT (SELECT count(*) FROM transportadores) AS t, (SELECT count(*) FROM transportador_zonas) AS z, (SELECT count(*) FROM flete_solicitudes) AS s',
        );
        expect(rows[0]).toEqual({ t: 0, z: 0, s: 0 });
      } finally {
        await cliente.query('ROLLBACK');
        cliente.release();
      }
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM flete_solicitudes')).toBe(9);
    });
  });

  describe('C · base nueva sin demostración', () => {
    it('aplica el esquema y omite la 0109: las tablas quedan vacías', async () => {
      await migrar(C!.pool, 'up', HASTA_0008);
      const v = await versiones(C!.pool);
      expect(v).toContain('0008');
      expect(v).not.toContain('0109');
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM transportadores')).toBe(0);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM flete_solicitudes')).toBe(0);
    });

    it('el trigger asigna slugs únicos y estables; los CHECK protegen vocabularios, contacto, foto y coherencias', async () => {
      const pool = C!.pool;
      await consultar(
        pool,
        `INSERT INTO departamentos (id, nombre, codigo_dane) VALUES ('11111111-1111-4111-8111-111111111111', 'Antioquia', '05');
         INSERT INTO municipios (id, departamento_id, nombre, codigo_dane, lat, lng)
         VALUES ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'Medellín', '05001', 6.24, -75.58);`,
      );
      const usuario = async (email: string): Promise<string> =>
        (
          await consultar<{ id: string }>(
            pool,
            `INSERT INTO usuarios (nombre, email, password_hash, municipio_id) VALUES ('Prueba', $1, 'x', '22222222-2222-4222-8222-222222222222') RETURNING id`,
            [email],
          )
        )[0].id;
      const transportador = async (usuarioId: string, nombre: string): Promise<{ id: string; slug: string }> =>
        (
          await consultar<{ id: string; slug: string }>(
            pool,
            `INSERT INTO transportadores (usuario_id, nombre_comercial, municipio_base_id)
             VALUES ($1, $2, '22222222-2222-4222-8222-222222222222') RETURNING id, slug`,
            [usuarioId, nombre],
          )
        )[0];
      const a = await transportador(await usuario('a@prueba.test'), 'Fletes Ñandú & Cía.');
      const b = await transportador(await usuario('b@prueba.test'), 'Fletes Ñandú & Cía');
      const c = await transportador(await usuario('c@prueba.test'), '¡¡!!');
      expect([a.slug, b.slug, c.slug]).toEqual(['fletes-nandu-cia', 'fletes-nandu-cia-2', 'transportador']);
      await consultar(pool, `UPDATE transportadores SET nombre_comercial = 'Otro nombre' WHERE id = $1`, [a.id]);
      expect((await consultar<{ slug: string }>(pool, 'SELECT slug FROM transportadores WHERE id = $1', [a.id]))[0].slug).toBe('fletes-nandu-cia');

      const falla = async (texto: string, parametros: unknown[] = []): Promise<string | undefined> => {
        try {
          await consultar(pool, texto, parametros);
          return undefined;
        } catch (e) {
          return (e as { code?: string }).code;
        }
      };
      expect(await falla(`UPDATE transportadores SET vehiculo = 'avion' WHERE id = $1`, [a.id])).toBe('23514');
      expect(await falla(`UPDATE transportadores SET whatsapp = '3001234567' WHERE id = $1`, [a.id])).toBe('23514');
      expect(await falla(`UPDATE transportadores SET foto = 'ftp://x' WHERE id = $1`, [a.id])).toBe('23514');
      expect(await falla(`UPDATE transportadores SET verificado = true WHERE id = $1`, [a.id])).toBe('23514');
      expect(await falla(`UPDATE transportadores SET verificado = true, verificado_en = now() WHERE id = $1`, [a.id])).toBeUndefined();

      const zona = `INSERT INTO transportador_zonas (transportador_id, departamento_id, municipio_id) VALUES ($1, '11111111-1111-4111-8111-111111111111', $2)`;
      expect(await falla(zona, [a.id, null])).toBeUndefined();
      expect(await falla(zona, [a.id, null])).toBe('23505'); // el departamento completo no se repite (NULLS NOT DISTINCT)
      expect(await falla(zona, [a.id, '22222222-2222-4222-8222-222222222222'])).toBeUndefined();

      const solicitud = `INSERT INTO flete_solicitudes (transportador_id, nombre, telefono, origen_municipio_id, destino_municipio_id, fecha,
                                                        tipo_carga, acepta_datos, estado, atendida_en)
                         VALUES ($1, 'Ana', '3001234567', '22222222-2222-4222-8222-222222222222', '22222222-2222-4222-8222-222222222222',
                                 current_date, $2, $3, $4, $5)`;
      expect(await falla(solicitud, [a.id, 'cosecha', true, 'nueva', null])).toBeUndefined();
      expect(await falla(solicitud, [a.id, 'cohetes', true, 'nueva', null])).toBe('23514');
      expect(await falla(solicitud, [a.id, 'cosecha', false, 'nueva', null])).toBe('23514');
      expect(await falla(solicitud, [a.id, 'cosecha', true, 'atendida', null])).toBe('23514');
      expect(await falla(solicitud, [a.id, 'cosecha', true, 'nueva', new Date().toISOString()])).toBe('23514');
      // Borrar el transportador se lleva sus zonas y solicitudes.
      await consultar(pool, 'DELETE FROM transportadores WHERE id = $1', [b.id]);
      await consultar(pool, 'DELETE FROM transportadores WHERE id = $1', [a.id]);
      expect(await contar(pool, 'SELECT count(*) AS n FROM transportador_zonas')).toBe(0);
      expect(await contar(pool, 'SELECT count(*) AS n FROM flete_solicitudes')).toBe(0);
    });

    it('la reversión de la 0008 quita tablas, columnas, trigger y funciones (y se puede volver a aplicar)', async () => {
      const pool = C!.pool;
      // La 0008 es la última aplicada en esta base: `down` la revierte.
      expect((await versiones(pool)).at(-1)).toBe('0008');
      await migrar(pool, 'down', HASTA_0008);
      expect(await versiones(pool)).not.toContain('0008');
      expect(await contar(pool, `SELECT count(*) AS n FROM pg_tables WHERE tablename IN ('transportador_zonas', 'flete_solicitudes')`)).toBe(0);
      expect(
        await contar(
          pool,
          `SELECT count(*) AS n FROM information_schema.columns WHERE table_name = 'transportadores'
              AND column_name IN ('slug', 'vehiculo', 'descripcion', 'telefono', 'whatsapp', 'foto', 'verificado', 'verificado_en')`,
        ),
      ).toBe(0);
      expect(await contar(pool, `SELECT count(*) AS n FROM pg_proc WHERE proname LIKE 'transportador%slug%'`)).toBe(0);
      expect(await contar(pool, `SELECT count(*) AS n FROM pg_trigger WHERE tgname = 'transportadores_slug'`)).toBe(0);
      // El transportador que quedó (c) conserva sus columnas de la 0001.
      expect(await contar(pool, 'SELECT count(*) AS n FROM transportadores')).toBe(1);

      await migrar(pool, 'up', HASTA_0008);
      expect(await slugs(pool)).toEqual(['transportador']);
    });
  });
});
