/**
 * Pruebas e2e de las migraciones de Membresías: 0005 (esquema, vista y funciones de exposición) y 0104 (datos de demostración
 * generados). Son solo SQL (no levantan Nest) y usan TRES bases vacías con nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`):
 *
 *   A · desplegada: lo que hay hoy en Easypanel con Experiencias (0001 a 0004 y 0100 a 0102); sobre eso se aplican las
 *       migraciones nuevas (0005, 0103 y 0104).
 *   B · nueva con demostración: 0001 a 0104 en orden de archivo; además se revierte la 0104 y se vuelve a aplicar.
 *   C · nueva sin demostración: lo mismo con INCLUIR_DATOS_DEMO=false (tablas vacías, configuración inicial).
 *
 * El `excluir` es EXPLÍCITO y no depende de `INCLUIR_DATOS_DEMO` (en CI vale `false`, que dejaría sin probar la 0100 ni la 0104).
 * La 0105 (Experiencias sin plan) tiene sus propias pruebas y se deja fuera de todos los escenarios.
 *
 *   docker compose up -d && npm run test:e2e
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { ejecutarMigraciones, esMigracionDeDatosDemo } from '../src/database/migrador.js';
import { crearBaseVacia, esMigracionPosteriorAlDespliegue } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

const DESPLEGADA_HOY = (a: string): boolean => /^(0005|0006|0103|0104|0105|0106)_/.test(a); // 0001 a 0004 y 0100 a 0102
const SIN_0105 = (a: string): boolean => /^(0006|0105|0106)_/.test(a); // 0001 a 0005 y 0100 a 0104
const SIN_DEMO = (a: string): boolean => esMigracionDeDatosDemo(a) || SIN_0105(a); // 0001 a 0005 y 0103

const A = await crearBaseVacia('memdesplegada');
const B = await crearBaseVacia('memnueva');
const C = await crearBaseVacia('memsindemo');
if (!A || !B || !C) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de migraciones de membresías.\n');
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
  (await consultar<{ version: string }>(pool, 'SELECT version FROM schema_migrations ORDER BY version')).map((f) => f.version);

const contar = async (pool: Pool, texto: string, parametros: unknown[] = []): Promise<number> =>
  Number((await consultar<{ n: string }>(pool, texto, parametros))[0].n);

const existe = async (pool: Pool, objeto: string): Promise<boolean> =>
  (await consultar<{ r: string | null }>(pool, 'SELECT to_regclass($1)::text AS r', [`public.${objeto}`]))[0].r !== null;

interface DatosJson {
  planes: { codigo: string; activo: boolean }[];
  membresias: { estado: string; venceEnDias: number | null; precioMensual: number | null; email: string; pagos: { monto: number }[] }[];
}
const datos = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'src', 'database', 'seeds', 'data', 'membresias.json'), 'utf8'),
) as DatosJson;
const vigentesDelJson = datos.membresias.filter((m) => m.estado === 'activa' && (m.venceEnDias ?? 0) >= 0);
const pagosDelJson = datos.membresias.flatMap((m) => m.pagos);

const TABLAS = ['membresia_config', 'membresia_planes', 'membresias', 'membresia_pagos'];

/** Lo que cualquier base con la 0005 debe tener, con o sin demostración. */
async function comprobarEsquema(pool: Pool): Promise<void> {
  for (const t of TABLAS) expect(await existe(pool, t), t).toBe(true);
  expect(await existe(pool, 'v_membresia_vigente')).toBe(true);
  // Una sola fila de configuración, con los valores iniciales del contrato.
  const config = await consultar(pool, 'SELECT precio_minimo, precio_maximo, exigir_membresia FROM membresia_config');
  expect(config).toEqual([{ precio_minimo: 19900, precio_maximo: 39900, exigir_membresia: true }]);
  // Una sola activa y una sola solicitada por usuario.
  const indices = (await consultar<{ indexname: string }>(pool, `SELECT indexname FROM pg_indexes WHERE tablename = 'membresias'`)).map(
    (i) => i.indexname,
  );
  expect(indices).toEqual(expect.arrayContaining(['membresias_una_activa_uk', 'membresias_una_solicitada_uk']));
  // El rol de la membresía de un mismo usuario no puede quedar sin plan: la FK existe.
  const permisos = (await consultar<{ codigo: string }>(pool, `SELECT codigo FROM permisos WHERE codigo LIKE 'membresias.%' ORDER BY codigo`)).map((p) => p.codigo);
  expect(permisos).toEqual(['membresias.gestionar', 'membresias.solicitar']);
  // Sin dueño (NULL) siempre se expone; un usuario sin membresía no, mientras se exija.
  const [f] = await consultar<{ sin_dueno: boolean; sin_membresia: boolean; prioridad: number; destacada: boolean }>(
    pool,
    `SELECT membresia_expone(NULL) AS sin_dueno, membresia_expone(gen_random_uuid()) AS sin_membresia,
            membresia_prioridad(gen_random_uuid()) AS prioridad, membresia_destacada(gen_random_uuid()) AS destacada`,
  );
  expect(f).toEqual({ sin_dueno: true, sin_membresia: false, prioridad: 0, destacada: false });
}

/** Lo que deja la 0104 en una base con los datos de demostración (dataset canónico). */
async function comprobarDemo(pool: Pool): Promise<void> {
  expect(await contar(pool, 'SELECT count(*) AS n FROM membresia_planes')).toBe(datos.planes.length);
  expect(await contar(pool, 'SELECT count(*) AS n FROM membresias')).toBe(datos.membresias.length);
  expect(await contar(pool, 'SELECT count(*) AS n FROM membresia_pagos')).toBe(pagosDelJson.length);
  expect(await contar(pool, `SELECT count(*) AS n FROM membresia_planes WHERE NOT activo`)).toBe(datos.planes.filter((p) => !p.activo).length);

  // La «vencida» no se guarda: son activas con la vigencia pasada.
  expect(await contar(pool, `SELECT count(*) AS n FROM membresias WHERE estado = 'vencida'`)).toBe(0);
  expect(await contar(pool, `SELECT count(*) AS n FROM membresias WHERE estado = 'activa' AND vence_en < current_date`)).toBe(
    datos.membresias.filter((m) => m.estado === 'activa' && (m.venceEnDias ?? 0) < 0).length,
  );
  expect(await contar(pool, 'SELECT count(*) AS n FROM v_membresia_vigente')).toBe(vigentesDelJson.length);
  expect(await contar(pool, 'SELECT COALESCE(sum(precio_mensual), 0) AS n FROM v_membresia_vigente')).toBe(
    vigentesDelJson.reduce((s, m) => s + (m.precioMensual ?? 0), 0),
  );
  expect(await contar(pool, 'SELECT COALESCE(sum(monto), 0) AS n FROM membresia_pagos')).toBe(pagosDelJson.reduce((s, p) => s + p.monto, 0));

  // Las fechas son relativas a hoy: Carolina (anfitriona demo) tiene una membresía premium que vence en 85 días.
  const [carolina] = await consultar<{ dias: number; plan: string; inicio: number }>(
    pool,
    `SELECT m.vence_en - current_date AS dias, p.codigo AS plan, current_date - m.inicio_en AS inicio
       FROM membresias m JOIN membresia_planes p ON p.id = m.plan_id JOIN usuarios u ON u.id = m.usuario_id
      WHERE u.email = 'carolina@experiencias.demo.zuagroo.test' AND m.estado = 'activa'`,
  );
  expect(carolina).toEqual({ dias: 85, plan: 'premium', inicio: 124 });

  // Cada pago lo registró el administrador de demostración.
  expect(await contar(pool, `SELECT count(*) AS n FROM membresia_pagos pg JOIN usuarios u ON u.id = pg.registrado_por WHERE u.email = 'admin@demo.zuagroo.test'`)).toBe(
    pagosDelJson.length,
  );
  // Las cortesías valen 0 y ningún periodo termina antes de empezar (los CHECK de la tabla ya lo imponen; se deja a la vista).
  expect(await contar(pool, `SELECT count(*) AS n FROM membresia_pagos WHERE metodo = 'cortesia' AND monto <> 0`)).toBe(0);

  // Exposición de la demo: las 35 tiendas aprobadas tienen membresía; las vigentes salen y las vencidas no.
  expect(await contar(pool, `SELECT count(*) AS n FROM aliados a WHERE a.estado = 'aprobado' AND NOT EXISTS (SELECT 1 FROM membresias m WHERE m.usuario_id = a.usuario_id AND m.estado = 'activa')`)).toBe(0);
  const expuestas = await contar(pool, `SELECT count(*) AS n FROM aliados a WHERE a.estado = 'aprobado' AND membresia_expone(a.usuario_id)`);
  const ocultas = await contar(pool, `SELECT count(*) AS n FROM aliados a WHERE a.estado = 'aprobado' AND NOT membresia_expone(a.usuario_id)`);
  expect(expuestas + ocultas).toBe(35);
  expect(ocultas).toBe(4);
  expect(expuestas).toBe(31);
  // Las tiendas pendientes o suspendidas no tienen membresía activa.
  expect(await contar(pool, `SELECT count(*) AS n FROM aliados a WHERE a.estado <> 'aprobado' AND EXISTS (SELECT 1 FROM membresias m WHERE m.usuario_id = a.usuario_id AND m.estado = 'activa')`)).toBe(0);
  // Un plan Premium da prioridad e insignia; uno Esencial, solo prioridad.
  const [premium] = await consultar<{ prioridad: number; destacada: boolean }>(
    pool,
    `SELECT membresia_prioridad(u.id) AS prioridad, membresia_destacada(u.id) AS destacada FROM usuarios u WHERE u.email = 'carolina@experiencias.demo.zuagroo.test'`,
  );
  expect(premium).toEqual({ prioridad: 90, destacada: true });
}

describe.skipIf(!A || !B || !C)('migraciones de Membresías (e2e, bases vacías)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
  });

  describe('A · base desplegada hoy (Experiencias) + migraciones nuevas', () => {
    let usuariosAntes = 0;
    let aliadosAntes = 0;

    it('antes de migrar no existe nada de membresías', async () => {
      await migrar(A!.pool, 'up', DESPLEGADA_HOY);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101', '0102']);
      for (const t of TABLAS) expect(await existe(A!.pool, t), t).toBe(false);
      usuariosAntes = await contar(A!.pool, 'SELECT count(*) AS n FROM usuarios');
      aliadosAntes = await contar(A!.pool, 'SELECT count(*) AS n FROM aliados');
      expect(usuariosAntes).toBeGreaterThan(100);
    });

    it('aplica 0005, 0103 y 0104 en orden y deja el esquema y la demostración', async () => {
      await migrar(A!.pool, 'up', SIN_0105);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0100', '0101', '0102', '0103', '0104']);
      await comprobarEsquema(A!.pool);
      await comprobarDemo(A!.pool);
    });

    it('no toca los datos que ya había (usuarios y tiendas)', async () => {
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM usuarios')).toBe(usuariosAntes);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM aliados')).toBe(aliadosAntes);
    });

    it('volver a correr «up» no duplica nada', async () => {
      await migrar(A!.pool, 'up', SIN_0105);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM membresias')).toBe(datos.membresias.length);
    });
  });

  describe('B · base nueva con demostración', () => {
    it('aplica 0001 a 0104 en orden de archivo', async () => {
      await migrar(B!.pool, 'up', SIN_0105);
      expect(await versiones(B!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0100', '0101', '0102', '0103', '0104']);
      await comprobarEsquema(B!.pool);
      await comprobarDemo(B!.pool);
    });

    it('la 0104 se revierte por id y deja intacta la configuración y lo que el admin haya creado después', async () => {
      // El admin crea su propio plan y su propia membresía antes de revertir la demostración.
      await consultar(
        B!.pool,
        `INSERT INTO membresia_planes (codigo, nombre, precio_mensual, roles) VALUES ('propio', 'Propio', 25000, ARRAY['vendedor'])`,
      );
      await consultar(B!.pool, `UPDATE membresia_config SET precio_maximo = 45000 WHERE id = 1`);

      await migrar(B!.pool, 'down', SIN_0105);
      expect((await versiones(B!.pool)).at(-1)).toBe('0103');
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM membresias')).toBe(0);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM membresia_pagos')).toBe(0);
      // Los planes de la demo se van (ya no tienen membresías); el que creó el admin se queda.
      expect((await consultar<{ codigo: string }>(B!.pool, 'SELECT codigo FROM membresia_planes')).map((p) => p.codigo)).toEqual(['propio']);
      expect((await consultar<{ precio_maximo: number }>(B!.pool, 'SELECT precio_maximo FROM membresia_config'))[0].precio_maximo).toBe(45000);
    });

    it('al volver a aplicarla queda como antes y respeta el plan del admin', async () => {
      await consultar(B!.pool, `UPDATE membresia_config SET precio_maximo = 39900 WHERE id = 1`);
      await migrar(B!.pool, 'up', SIN_0105);
      expect((await versiones(B!.pool)).at(-1)).toBe('0104');
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM membresias')).toBe(datos.membresias.length);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM membresia_pagos')).toBe(pagosDelJson.length);
      expect(await contar(B!.pool, `SELECT count(*) AS n FROM membresia_planes WHERE codigo = 'propio'`)).toBe(1);
    });

    it('si el plan ya existía con otro id, la 0104 lo busca por código y no falla', async () => {
      // Se simula una base donde el admin ya había creado un plan «premium» antes de aplicar la demostración.
      await migrar(B!.pool, 'down', SIN_0105);
      await consultar(
        B!.pool,
        `INSERT INTO membresia_planes (codigo, nombre, precio_mensual, roles) VALUES ('premium', 'Premium del admin', 39900, ARRAY['vendedor','anfitrion','profesional','transportador'])`,
      );
      await migrar(B!.pool, 'up', SIN_0105);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM membresias')).toBe(datos.membresias.length);
      expect(await contar(B!.pool, `SELECT count(*) AS n FROM membresia_planes WHERE codigo = 'premium'`)).toBe(1);
      expect(
        await contar(B!.pool, `SELECT count(*) AS n FROM membresias m JOIN membresia_planes p ON p.id = m.plan_id WHERE p.nombre = 'Premium del admin'`),
      ).toBeGreaterThan(0);
    });
  });

  describe('C · base nueva sin demostración (INCLUIR_DATOS_DEMO=false)', () => {
    it('aplica el esquema y omite la 0104', async () => {
      await migrar(C!.pool, 'up', SIN_DEMO);
      expect(await versiones(C!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0103']);
      await comprobarEsquema(C!.pool);
    });

    it('deja las tablas vacías: sin planes ni membresías', async () => {
      for (const t of ['membresia_planes', 'membresias', 'membresia_pagos'])
        expect(await contar(C!.pool, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM v_membresia_vigente')).toBe(0);
    });

    it('la reversión de la 0005 limpia todo lo que creó', async () => {
      // La última aplicada es la 0103 (retiro de comisiones); se revierte primero y después la 0005.
      await migrar(C!.pool, 'down', SIN_DEMO);
      await migrar(C!.pool, 'down', SIN_DEMO);
      expect((await versiones(C!.pool)).at(-1)).toBe('0004');
      for (const t of TABLAS) expect(await existe(C!.pool, t), t).toBe(false);
      expect(await existe(C!.pool, 'v_membresia_vigente')).toBe(false);
      expect(await contar(C!.pool, `SELECT count(*) AS n FROM permisos WHERE codigo LIKE 'membresias.%'`)).toBe(0);
      const funciones = await contar(C!.pool, `SELECT count(*) AS n FROM pg_proc WHERE proname LIKE 'membresia\\_%'`);
      expect(funciones).toBe(0);
    });
  });
});
