/**
 * Pruebas e2e de la migración 0006 (foto de perfil de los profesionales). Son solo SQL (no levantan Nest) y usan TRES bases
 * vacías con nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`):
 *
 *   A · desplegada: todo lo que hay hoy en Easypanel salvo la 0006 (con la demostración); sobre eso se aplica la 0006 y se
 *       prueba el CHECK de la columna.
 *   B · nueva con demostración: todas en orden de archivo; la 0006 corre ANTES que la 0100 (que no sabe nada de `foto`),
 *       así que las fichas demo quedan con `foto` NULL.
 *   C · reversión: solo 0001 a 0006 (el migrador revierte únicamente la última versión aplicada, y aquí es la 0006).
 *
 * El `excluir` es EXPLÍCITO y no depende de `INCLUIR_DATOS_DEMO` (en CI vale `false`, que dejaría sin probar la 0100).
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { ejecutarMigraciones } from '../src/database/migrador.js';
import { crearBaseVacia, esMigracionPosteriorAlDespliegue } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

/** Las migraciones posteriores a la 0105 (p. ej. las fotos de demostración, 0106) tienen sus propias pruebas. */
const POSTERIORES = (a: string): boolean => a.slice(0, 4) >= '0106';
const SIN_0006 = (a: string): boolean => a.startsWith('0006_') || POSTERIORES(a);
const TODAS = POSTERIORES; // 0001 a 0105 en orden de archivo
const HASTA_0006 = (a: string): boolean => a.slice(0, 4) > '0006'; // solo 0001 a 0006

const A = await crearBaseVacia('proffotoa');
const B = await crearBaseVacia('proffotob');
const C = await crearBaseVacia('proffotoc');
if (!A || !B || !C) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de la migración 0006.\n');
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

const contar = async (pool: Pool, texto: string): Promise<number> =>
  Number((await consultar<{ n: string }>(pool, texto))[0].n);

/** Metadatos de `profesionales.foto`; `undefined` si la columna no existe. */
const columnaFoto = async (pool: Pool) =>
  (
    await consultar<{ data_type: string; is_nullable: string; column_default: string | null }>(
      pool,
      `SELECT data_type, is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profesionales' AND column_name = 'foto'`,
    )
  )[0];

const restriccion = async (pool: Pool): Promise<number> =>
  contar(pool, `SELECT count(*) AS n FROM pg_constraint WHERE conname = 'profesionales_foto_check'`);

/** Intenta poner `foto` a una ficha y devuelve el código de error de PostgreSQL (o `null` si se aceptó). */
async function ponerFoto(pool: Pool, foto: string | null): Promise<string | null> {
  try {
    await consultar(
      pool,
      `UPDATE profesionales SET foto = $1 WHERE id = (SELECT id FROM profesionales ORDER BY id LIMIT 1)`,
      [foto],
    );
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? 'desconocido';
  }
}

describe.skipIf(!A || !B || !C)('migración 0006 · foto de profesionales (e2e, bases vacías)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
  });

  describe('A · base desplegada hoy + 0006', () => {
    let fichasAntes = 0;

    it('antes de migrar no existe la columna y hay fichas de demostración', async () => {
      await migrar(A!.pool, 'up', SIN_0006);
      expect(await versiones(A!.pool)).not.toContain('0006');
      expect(await columnaFoto(A!.pool)).toBeUndefined();
      fichasAntes = await contar(A!.pool, 'SELECT count(*) AS n FROM profesionales');
      expect(fichasAntes).toBeGreaterThanOrEqual(8);
    });

    it('la 0006 agrega `foto` (texto, opcional, sin default) y no pierde ni cambia fichas', async () => {
      await migrar(A!.pool, 'up', TODAS);
      expect(await versiones(A!.pool)).toContain('0006');
      expect(await columnaFoto(A!.pool)).toEqual({ data_type: 'text', is_nullable: 'YES', column_default: null });
      expect(await restriccion(A!.pool)).toBe(1);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM profesionales')).toBe(fichasAntes);
      // Las fichas que ya existían quedan sin foto.
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM profesionales WHERE foto IS NOT NULL')).toBe(0);
    });

    it('el CHECK acepta NULL y enlaces http(s) de hasta 500 caracteres y rechaza lo demás (23514)', async () => {
      expect(await ponerFoto(A!.pool, null)).toBeNull();
      expect(await ponerFoto(A!.pool, 'https://fotos.ejemplo.co/camila.jpg')).toBeNull();
      expect(await ponerFoto(A!.pool, 'http://fotos.ejemplo.co/camila.jpg')).toBeNull();
      const justo = `https://fotos.ejemplo.co/${'a'.repeat(500 - 'https://fotos.ejemplo.co/'.length)}`;
      expect(await ponerFoto(A!.pool, justo)).toBeNull();
      for (const mala of ['ftp://fotos.ejemplo.co/a.jpg', 'camila.jpg', 'javascript:alert(1)', `${justo}a`]) {
        expect(await ponerFoto(A!.pool, mala), mala).toBe('23514');
      }
    });

    it('volver a correr «up» no hace nada', async () => {
      await migrar(A!.pool, 'up', TODAS);
      expect(await columnaFoto(A!.pool)).toBeDefined();
    });
  });

  describe('B · base nueva con demostración (todas en orden de archivo)', () => {
    it('la 0006 corre antes que la 0100 y las fichas demo quedan sin foto', async () => {
      await migrar(B!.pool, 'up', TODAS);
      const v = await versiones(B!.pool);
      expect(v.indexOf('0006')).toBeGreaterThan(v.indexOf('0005'));
      expect(v.indexOf('0006')).toBeLessThan(v.indexOf('0100'));
      expect(await columnaFoto(B!.pool)).toEqual({ data_type: 'text', is_nullable: 'YES', column_default: null });
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM profesionales')).toBeGreaterThanOrEqual(8);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM profesionales WHERE foto IS NOT NULL')).toBe(0);
    });
  });

  describe('C · reversión (0001 a 0006)', () => {
    it('revertir la 0006 quita la columna y su CHECK, y se puede volver a aplicar', async () => {
      await migrar(C!.pool, 'up', HASTA_0006);
      expect(await versiones(C!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0006']);
      expect(await columnaFoto(C!.pool)).toBeDefined();
      expect(await restriccion(C!.pool)).toBe(1);

      await migrar(C!.pool, 'down', HASTA_0006);
      expect(await versiones(C!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005']);
      expect(await columnaFoto(C!.pool)).toBeUndefined();
      expect(await restriccion(C!.pool)).toBe(0);

      await migrar(C!.pool, 'up', HASTA_0006);
      expect(await columnaFoto(C!.pool)).toBeDefined();
      expect(await restriccion(C!.pool)).toBe(1);
    });
  });
});
