/**
 * Pruebas e2e de las migraciones de Experiencias: 0004 (esquema + rol anfitrion) y 0102 (datos de demostración generados).
 * Son solo SQL (no levantan Nest) y usan TRES bases vacías con nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`):
 *
 *   A · desplegada: lo que hay hoy en Easypanel con Profesionales (0001, 0002, 0003, 0100 y 0101); sobre eso se aplican la 0004
 *       y después la 0102.
 *   B · nueva con demostración: 0001 a 0102 en orden de archivo; además se revierte la cadena (0102, 0101, 0100 y 0004).
 *   C · nueva sin demostración: 0001 a 0004 (INCLUIR_DATOS_DEMO=false).
 *
 * El `excluir` es EXPLÍCITO y no depende de `INCLUIR_DATOS_DEMO` (en CI vale `false`, que dejaría sin probar la 0100 ni la 0102).
 *
 *   docker compose up -d && npm run test:e2e
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { faltantesDeEstablecimiento } from '../src/modules/experiencias/domain/establecimiento.js';
import { ejecutarMigraciones, esMigracionDeDatosDemo } from '../src/database/migrador.js';
import { crearBaseVacia, esMigracionPosteriorAlDespliegue } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

// Lo posterior a Experiencias se deja fuera en todos los escenarios: la 0103 (retiro de comisiones, con su propia prueba en
// migraciones-comisiones.e2e-spec.ts; borra tablas que la `0100.down` necesita para su TRUNCATE) y la 0005 (membresías), 0104 (su
// demostración) y 0105 (Experiencias sin plan fijo), que quitan columnas y tablas que la 0102 todavía usa.
const RETIRO_COMISIONES = (a: string): boolean => /^(0005|0006|0103|0104|0105|0106)_/.test(a);
const SIN_EXPERIENCIAS = (a: string): boolean => /^(0004|0005|0006|0102|0103|0104|0105|0106)_/.test(a); // = 0001, 0002, 0003, 0100, 0101
const SIN_0102 = (a: string): boolean => /^(0005|0006|0102|0103|0104|0105|0106)_/.test(a); // 0001 a 0004, 0100, 0101
const SIN_DEMO = (a: string): boolean => esMigracionDeDatosDemo(a) || RETIRO_COMISIONES(a); // 0001 a 0004
const TODAS = RETIRO_COMISIONES; // 0001 a 0102

const A = await crearBaseVacia('expdesplegada');
const B = await crearBaseVacia('expnueva');
const C = await crearBaseVacia('expsindemo');
if (!A || !B || !C) {
  // oxlint-disable-next-line no-console
  console.warn(
    '\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de migraciones de experiencias.\n',
  );
  await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
}

async function migrar(pool: Pool, orden: 'up' | 'down', excluir: (archivo: string) => boolean): Promise<void> {
  const silencio = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    // Las migraciones posteriores al despliegue (0007, 0009, 0107…) tienen sus propias pruebas.
    await ejecutarMigraciones(pool, orden, { excluir: (a) => esMigracionPosteriorAlDespliegue(a) || excluir(a) });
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

const existeTabla = async (pool: Pool, tabla: string): Promise<boolean> =>
  (await consultar<{ r: string | null }>(pool, 'SELECT to_regclass($1)::text AS r', [`public.${tabla}`]))[0].r !== null;

const TABLAS_EXPERIENCIAS = ['establecimientos', 'experiencias', 'experiencia_solicitudes', 'establecimiento_eventos'];
const TABLAS_DE_NEGOCIO = [
  'usuarios',
  'profesionales',
  'servicios',
  'aliados',
  'productos',
  'pedidos',
  'municipios',
  'comisiones',
];

const conteos = async (pool: Pool, tablas: string[]): Promise<Record<string, number>> =>
  Object.fromEntries(
    await Promise.all(tablas.map(async (t) => [t, await contar(pool, `SELECT count(*) AS n FROM ${t}`)] as const)),
  );

/** Cada establecimiento PUBLICADO cumple la completitud del contrato (invariante I1), calculada con el mismo dominio del back. */
async function publicadosIncompletos(pool: Pool): Promise<string[]> {
  const filas = await consultar<Record<string, unknown>>(
    pool,
    `SELECT est.slug, est.tipo, est.resumen, est.descripcion, est.telefono, est.whatsapp, est.condiciones, est.bioseguridad,
            (SELECT count(*) FROM experiencias e WHERE e.establecimiento_id = est.id AND e.activa)::int AS activas
       FROM establecimientos est WHERE est.estado = 'publicado'`,
  );
  return filas
    .filter(
      (f) =>
        faltantesDeEstablecimiento({
          tipo: f.tipo as string,
          resumen: f.resumen as string,
          descripcion: f.descripcion as string,
          telefono: f.telefono as string | null,
          whatsapp: f.whatsapp as string | null,
          condiciones: f.condiciones as string,
          bioseguridad: f.bioseguridad as string,
          experienciasActivas: f.activas as number,
        }).length > 0,
    )
    .map((f) => f.slug as string);
}

describe.skipIf(!A || !B || !C)('Migraciones de Experiencias (e2e, bases desechables)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
  });

  describe('base ya desplegada (A): 0001, 0002, 0003, 0100 y 0101, y después la 0004 y la 0102', () => {
    let antes: Record<string, number>;

    beforeAll(async () => {
      await migrar(A!.pool, 'up', SIN_EXPERIENCIAS);
      antes = await conteos(A!.pool, TABLAS_DE_NEGOCIO);
    }, 120_000);

    it('punto de partida = la rama con Profesionales: sin las tablas de Experiencias ni el rol', async () => {
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0100', '0101']);
      for (const t of TABLAS_EXPERIENCIAS) expect(await existeTabla(A!.pool, t)).toBe(false);
      expect(await contar(A!.pool, `SELECT count(*) AS n FROM roles WHERE codigo = 'anfitrion'`)).toBe(0);
      expect(antes.usuarios).toBe(129);
    });

    it('la 0004 se aplica sin perder filas: crea las cuatro tablas vacías, el rol y sus permisos', async () => {
      await migrar(A!.pool, 'up', SIN_0102);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101']);
      expect(await conteos(A!.pool, TABLAS_DE_NEGOCIO)).toEqual(antes);
      for (const t of TABLAS_EXPERIENCIAS) {
        expect(await existeTabla(A!.pool, t), t).toBe(true);
        expect(await contar(A!.pool, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
      }
      expect(await contar(A!.pool, `SELECT count(*) AS n FROM roles WHERE codigo = 'anfitrion'`)).toBe(1);
      const permisos = await consultar<{ permiso: string }>(
        A!.pool,
        `SELECT p.codigo AS permiso FROM roles_permisos rp JOIN roles r ON r.id = rp.rol_id JOIN permisos p ON p.id = rp.permiso_id
          WHERE r.codigo = 'anfitrion' ORDER BY 1`,
      );
      expect(permisos.map((p) => p.permiso)).toEqual(['catalogo.ver', 'experiencias.gestionar']);
      expect(
        await contar(
          A!.pool,
          `SELECT count(*) AS n FROM roles_permisos rp JOIN roles r ON r.id = rp.rol_id JOIN permisos p ON p.id = rp.permiso_id WHERE r.codigo = 'admin' AND p.codigo = 'experiencias.moderar'`,
        ),
      ).toBe(1);
    });

    it('la 0102 carga la demostración: 14 establecimientos (10 publicados), 38 experiencias, 28 solicitudes y 5 anfitriones nuevos', async () => {
      await migrar(A!.pool, 'up', TODAS);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101', '0102']);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM establecimientos')).toBe(14);
      expect(await contar(A!.pool, `SELECT count(*) AS n FROM establecimientos WHERE estado = 'publicado'`)).toBe(10);
      expect(await contar(A!.pool, `SELECT count(*) AS n FROM establecimientos WHERE estado = 'pendiente'`)).toBe(3);
      expect(
        await contar(
          A!.pool,
          `SELECT count(*) AS n FROM establecimientos WHERE estado = 'suspendido' AND motivo_suspension IS NOT NULL`,
        ),
      ).toBe(1);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM experiencias')).toBe(38);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM experiencia_solicitudes')).toBe(28);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM establecimiento_eventos')).toBeGreaterThan(3000);
      const despues = await conteos(A!.pool, TABLAS_DE_NEGOCIO);
      expect(despues).toEqual({ ...antes, usuarios: antes.usuarios + 5 });
    });

    it('los anfitriones de demostración entran con demo1234 (el mismo hash que la 0100) y son dueños de 5 establecimientos', async () => {
      const filas = await consultar<{ email: string; mismo_hash: boolean; establecimientos: string; rol: string }>(
        A!.pool,
        `SELECT u.email, u.password_hash = (SELECT password_hash FROM usuarios WHERE email = 'admin@demo.zuagroo.test') AS mismo_hash,
                (SELECT count(*) FROM establecimientos e WHERE e.usuario_id = u.id) AS establecimientos, r.codigo AS rol
           FROM usuarios u JOIN usuarios_roles ur ON ur.usuario_id = u.id JOIN roles r ON r.id = ur.rol_id
          WHERE r.codigo = 'anfitrion' ORDER BY u.email`,
      );
      expect(filas.map((f) => f.email)).toEqual([
        'carolina@experiencias.demo.zuagroo.test',
        'daniela@experiencias.demo.zuagroo.test',
        'jose.luis@experiencias.demo.zuagroo.test',
        'marlon@experiencias.demo.zuagroo.test',
        'valentina@experiencias.demo.zuagroo.test',
      ]);
      for (const f of filas) {
        expect(f.mismo_hash, f.email).toBe(true);
        expect(Number(f.establecimientos), f.email).toBe(1);
      }
    });

    it('todo establecimiento publicado de la demostración cumple la completitud (invariante I1)', async () => {
      expect(await publicadosIncompletos(A!.pool)).toEqual([]);
    });

    it('las fechas relativas quedan en el pasado reciente y las solicitudes atendidas tienen atendida_en', async () => {
      expect(
        await contar(
          A!.pool,
          `SELECT count(*) AS n FROM establecimiento_eventos WHERE created_at > now() OR created_at < now() - interval '31 days'`,
        ),
      ).toBe(0);
      expect(await contar(A!.pool, `SELECT count(*) AS n FROM experiencia_solicitudes WHERE created_at > now()`)).toBe(
        0,
      );
      expect(
        await contar(
          A!.pool,
          `SELECT count(*) AS n FROM experiencia_solicitudes WHERE (estado = 'nueva') <> (atendida_en IS NULL)`,
        ),
      ).toBe(0);
    });

    it('es idempotente: volver a ejecutar el SQL de la 0102 no duplica nada', async () => {
      const sql = readFileSync(
        join(import.meta.dirname, '..', 'src', 'database', 'migrations', '0102_experiencias_datos_demo.up.sql'),
        'utf8',
      );
      const antesEventos = await contar(A!.pool, 'SELECT count(*) AS n FROM establecimiento_eventos');
      await A!.pool.query(sql);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM establecimientos')).toBe(14);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM experiencias')).toBe(38);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM experiencia_solicitudes')).toBe(28);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM usuarios')).toBe(antes.usuarios + 5);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM establecimiento_eventos')).toBe(antesEventos);
    });

    it('revertir la 0102 borra solo la demostración y deja lo demás intacto', async () => {
      // un establecimiento «real» creado por alguien, que la reversión no debe tocar
      await A!.pool.query(
        `INSERT INTO establecimientos (slug, nombre, municipio_id) SELECT 'finca-real', 'Finca Real', id FROM municipios LIMIT 1`,
      );
      await migrar(A!.pool, 'down', TODAS);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101']);
      expect(await consultar(A!.pool, 'SELECT slug FROM establecimientos')).toEqual([{ slug: 'finca-real' }]);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM experiencias')).toBe(0);
      expect(await conteos(A!.pool, TABLAS_DE_NEGOCIO)).toEqual(antes);
      expect(
        await contar(A!.pool, `SELECT count(*) AS n FROM usuarios WHERE email LIKE '%@experiencias.demo.zuagroo.test'`),
      ).toBe(0);
    });
  });

  describe('base nueva con demostración (B): 0001 a 0102 en orden de archivo', () => {
    beforeAll(async () => {
      await migrar(B!.pool, 'up', TODAS);
    }, 120_000);

    it('aplica todas en orden y deja la misma demostración que la base desplegada', async () => {
      expect(await versiones(B!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101', '0102']);
      expect(
        await conteos(B!.pool, ['establecimientos', 'experiencias', 'experiencia_solicitudes', 'usuarios']),
      ).toEqual({
        establecimientos: 14,
        experiencias: 38,
        experiencia_solicitudes: 28,
        usuarios: 134,
      });
      expect(await publicadosIncompletos(B!.pool)).toEqual([]);
    });

    it('los CHECK de la base protegen los vocabularios y las coherencias', async () => {
      const intento = (texto: string, parametros: unknown[] = []) => B!.pool.query(texto, parametros);
      const [{ id: muni }] = await consultar<{ id: string }>(B!.pool, 'SELECT id FROM municipios LIMIT 1');
      await expect(
        intento(`INSERT INTO establecimientos (slug, nombre, municipio_id, tipo) VALUES ('x1', 'X', $1, 'hotel')`, [
          muni,
        ]),
      ).rejects.toThrow(/establecimientos_tipo_check/);
      await expect(
        intento(`INSERT INTO establecimientos (slug, nombre, municipio_id, whatsapp) VALUES ('x2', 'X', $1, '123')`, [
          muni,
        ]),
      ).rejects.toThrow(/establecimientos_whatsapp_check/);
      await expect(
        intento(`INSERT INTO establecimientos (slug, nombre, municipio_id, lat) VALUES ('x3', 'X', $1, 7)`, [muni]),
      ).rejects.toThrow(/establecimientos_coordenadas_check/);
      await expect(
        intento(
          `INSERT INTO establecimientos (slug, nombre, municipio_id, estado, motivo_suspension) VALUES ('x4', 'X', $1, 'publicado', 'no')`,
          [muni],
        ),
      ).rejects.toThrow(/establecimientos_motivo_coherente/);
      await expect(
        intento(
          `INSERT INTO establecimientos (slug, nombre, municipio_id) VALUES ('finca-lechera-el-paramo', 'Repetido', $1)`,
          [muni],
        ),
      ).rejects.toThrow(/establecimientos_slug_key/);
      const [{ id: est }] = await consultar<{ id: string }>(B!.pool, 'SELECT id FROM establecimientos LIMIT 1');
      await expect(
        intento(
          `INSERT INTO experiencias (establecimiento_id, titulo, categoria, hora_inicio) VALUES ($1, 'X', 'pesca', '08:00')`,
          [est],
        ),
      ).rejects.toThrow(/experiencias_horario_check/);
      await expect(
        intento(`INSERT INTO experiencias (establecimiento_id, titulo, categoria) VALUES ($1, 'X', 'spa')`, [est]),
      ).rejects.toThrow(/experiencias_categoria_check/);
      await expect(
        intento(
          `INSERT INTO experiencia_solicitudes (establecimiento_id, nombre, telefono, num_personas, acepta_datos) VALUES ($1, 'X', '300', 2, false)`,
          [est],
        ),
      ).rejects.toThrow(/experiencia_solicitudes_acepta_check/);
    });

    it('un dueño solo puede tener un establecimiento y el trigger updated_at funciona', async () => {
      const [{ usuario_id }] = await consultar<{ usuario_id: string }>(
        B!.pool,
        'SELECT usuario_id FROM establecimientos WHERE usuario_id IS NOT NULL LIMIT 1',
      );
      const [{ id: muni }] = await consultar<{ id: string }>(B!.pool, 'SELECT id FROM municipios LIMIT 1');
      await expect(
        B!.pool.query(
          `INSERT INTO establecimientos (usuario_id, slug, nombre, municipio_id) VALUES ($1, 'otro-del-mismo', 'Otro', $2)`,
          [usuario_id, muni],
        ),
      ).rejects.toThrow(/establecimientos_usuario_id_key/);
      const [{ antes }] = await consultar<{ antes: string }>(
        B!.pool,
        `SELECT updated_at::text AS antes FROM establecimientos WHERE slug = 'finca-lechera-el-paramo'`,
      );
      await B!.pool.query(`UPDATE establecimientos SET resumen = resumen WHERE slug = 'finca-lechera-el-paramo'`);
      const [{ despues }] = await consultar<{ despues: string }>(
        B!.pool,
        `SELECT updated_at::text AS despues FROM establecimientos WHERE slug = 'finca-lechera-el-paramo'`,
      );
      expect(despues > antes).toBe(true);
    });

    it('revertir la cadena (0102, 0101, 0100, 0005 y 0004) deja la base sin Experiencias ni el rol y el CHECK de roles como antes', async () => {
      // La `0100.down` hace TRUNCATE también de las tablas de membresías (0005): sin ellas fallaría. Se aplica antes (solo ella)
      // y la cadena la revierte entre la 0100 y la 0004.
      await migrar(B!.pool, 'up', (a) => !a.startsWith('0005_'));
      for (const esperada of ['0102', '0101', '0100', '0005', '0004']) {
        const antes = await versiones(B!.pool);
        // `TODAS` oculta la 0005 y el migrador no puede revertir una migración que no ve: aquí solo se ocultan las posteriores.
        await migrar(B!.pool, 'down', (a) => /^(0006|0103|0104|0105|0106)_/.test(a));
        expect(antes.at(-1)).toBe(esperada);
        expect(await versiones(B!.pool)).toEqual(antes.slice(0, -1));
      }
      for (const t of TABLAS_EXPERIENCIAS) expect(await existeTabla(B!.pool, t), t).toBe(false);
      expect(await contar(B!.pool, `SELECT count(*) AS n FROM roles WHERE codigo = 'anfitrion'`)).toBe(0);
      expect(await contar(B!.pool, `SELECT count(*) AS n FROM permisos WHERE codigo LIKE 'experiencias.%'`)).toBe(0);
      await expect(B!.pool.query(`INSERT INTO roles (codigo, nombre) VALUES ('anfitrion', 'X')`)).rejects.toThrow(
        /roles_codigo_check/,
      );
      // y se puede volver a subir
      await migrar(B!.pool, 'up', TODAS);
      expect(await versiones(B!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101', '0102']);
    }, 120_000);
  });

  describe('base nueva sin demostración (C): 0001 a 0004', () => {
    beforeAll(async () => {
      await migrar(C!.pool, 'up', SIN_DEMO);
    }, 120_000);

    it('crea el esquema y el rol, pero ningún dato de demostración', async () => {
      expect(await versiones(C!.pool)).toEqual(['0001', '0002', '0003', '0004']);
      for (const t of TABLAS_EXPERIENCIAS) {
        expect(await existeTabla(C!.pool, t), t).toBe(true);
        expect(await contar(C!.pool, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
      }
      expect(await contar(C!.pool, `SELECT count(*) AS n FROM roles WHERE codigo = 'anfitrion'`)).toBe(1);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM usuarios')).toBe(0);
    });
  });
});
