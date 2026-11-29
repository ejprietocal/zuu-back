/**
 * Pruebas e2e de la migración 0106 (fotos de demostración por enlace). Son solo SQL (no levantan Nest) y usan TRES bases vacías
 * con nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`):
 *
 *   A · desplegada: todo hasta la 0105 con datos de demostración (lo que habrá en Easypanel antes de esta entrega); el usuario
 *       ya había puesto una foto propia a un producto, a un establecimiento y a un profesional; luego se aplica la 0106 y esas
 *       fotos NO se pisan.
 *   B · nueva con demostración: 0001 a 0106 en orden de archivo; la 0106 se revierte (deja sin foto solo lo suyo) y se vuelve a
 *       aplicar (idempotente).
 *   C · nueva sin demostración (INCLUIR_DATOS_DEMO=false): la 0106 se omite y las tablas quedan vacías.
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

const HASTA_0105 = (a: string): boolean => a.slice(0, 4) >= '0106'; // 0001 a 0105
const TODAS = (): boolean => false; // 0001 a 0106
const SIN_DEMO = (a: string): boolean => esMigracionDeDatosDemo(a); // sin 0100 a 0102, 0104 ni 0106

const A = await crearBaseVacia('fotosdesplegada');
const B = await crearBaseVacia('fotosnueva');
const C = await crearBaseVacia('fotossindemo');
if (!A || !B || !C) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de la migración de fotos.\n');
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

interface DatosJson {
  fuentes: Record<string, { url: string }>;
  productos: Record<string, string>;
  establecimientos: Record<string, { imagen: string; galeria: string[] }>;
  experiencias: Record<string, { imagen: string; galeria: string[] }>;
  profesionales: Record<string, string>;
}
const datos = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'database', 'seeds', 'data', 'fotos-demo.json'), 'utf8')) as DatosJson;
const url = (id: string): string => datos.fuentes[id].url;

const FOTO_PROPIA = 'https://fotos.example.com/propia.jpg';

/** Lo que deja la 0106 en una base con los datos de demostración. */
async function comprobarFotos(pool: Pool, propias = false): Promise<void> {
  // Todos los productos de la demostración salen con foto (la de su nombre o, si no, la de su categoría).
  expect(await contar(pool, 'SELECT count(*) AS n FROM productos WHERE imagen IS NULL')).toBe(0);
  const huevo = await consultar<{ imagen: string }>(pool, `SELECT DISTINCT imagen FROM productos WHERE nombre = 'Huevo AA'`);
  expect(huevo.map((h) => h.imagen)).toEqual(propias ? expect.arrayContaining([FOTO_PROPIA]) : [url(datos.productos['Huevo AA'])]);

  // Establecimientos y experiencias: portada y galería de la demostración (máx. 3 y 2).
  expect(await contar(pool, 'SELECT count(*) AS n FROM establecimientos WHERE imagen IS NULL')).toBe(0);
  expect(await contar(pool, 'SELECT count(*) AS n FROM experiencias WHERE imagen IS NULL')).toBe(0);
  expect(await contar(pool, 'SELECT max(cardinality(galeria)) AS n FROM establecimientos')).toBeLessThanOrEqual(3);
  expect(await contar(pool, 'SELECT max(cardinality(galeria)) AS n FROM experiencias')).toBeLessThanOrEqual(2);
  const [id, g] = Object.entries(datos.establecimientos).find(([, e]) => e.galeria.length === 3)!;
  const [est] = await consultar<{ imagen: string; galeria: string[] }>(pool, 'SELECT imagen, galeria FROM establecimientos WHERE id = $1', [id]);
  if (!propias) expect(est).toEqual({ imagen: url(g.imagen), galeria: g.galeria.map(url) });

  // Profesionales: los de la base de demostración (0100) salen con su retrato.
  expect(await contar(pool, 'SELECT count(*) AS n FROM profesionales WHERE foto IS NULL')).toBe(0);
  const [camila] = await consultar<{ foto: string }>(
    pool,
    `SELECT p.foto FROM profesionales p JOIN usuarios u ON u.id = p.usuario_id WHERE u.email = 'camila@demo.zuagroo.test'`,
  );
  expect(camila.foto).toBe(url(datos.profesionales['camila@demo.zuagroo.test']));
}

describe.skipIf(!A || !B || !C)('migración de fotos de demostración (0106, e2e, bases vacías)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
  });

  describe('A · base desplegada (hasta la 0105) + 0106', () => {
    it('antes de la 0106 ningún producto, establecimiento ni profesional tiene foto', async () => {
      await migrar(A!.pool, 'up', HASTA_0105);
      expect((await versiones(A!.pool)).at(-1)).toBe('0105');
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM productos WHERE imagen IS NOT NULL')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM establecimientos WHERE imagen IS NOT NULL')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM profesionales WHERE foto IS NOT NULL')).toBe(0);
    });

    it('la 0106 no pisa una foto que ya tenga el producto, el establecimiento o el profesional', async () => {
      // Fotos «reales» cargadas por usuarios antes de la 0106.
      await consultar(A!.pool, `UPDATE productos SET imagen = $1 WHERE id = (SELECT id FROM productos WHERE nombre = 'Huevo AA' ORDER BY id LIMIT 1)`, [FOTO_PROPIA]);
      const [idEst] = Object.entries(datos.establecimientos).find(([, e]) => e.galeria.length === 3)!;
      await consultar(A!.pool, `UPDATE establecimientos SET imagen = $1 WHERE id = $2`, [FOTO_PROPIA, idEst]);
      await consultar(
        A!.pool,
        `UPDATE profesionales SET foto = $1 WHERE usuario_id = (SELECT id FROM usuarios WHERE email = 'camila@demo.zuagroo.test')`,
        [FOTO_PROPIA],
      );

      await migrar(A!.pool, 'up', TODAS);
      expect((await versiones(A!.pool)).at(-1)).toBe('0106');

      expect(await contar(A!.pool, `SELECT count(*) AS n FROM productos WHERE imagen = $1`, [FOTO_PROPIA])).toBe(1);
      const [est] = await consultar<{ imagen: string; galeria: string[] }>(A!.pool, 'SELECT imagen, galeria FROM establecimientos WHERE id = $1', [idEst]);
      expect(est.imagen).toBe(FOTO_PROPIA); // su portada propia se respeta (y, por tanto, su galería no se completa)
      expect(est.galeria).toEqual([]);
      const [camila] = await consultar<{ foto: string }>(
        A!.pool,
        `SELECT p.foto FROM profesionales p JOIN usuarios u ON u.id = p.usuario_id WHERE u.email = 'camila@demo.zuagroo.test'`,
      );
      expect(camila.foto).toBe(FOTO_PROPIA);
      // Todo lo demás sí queda con foto.
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM productos WHERE imagen IS NULL')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM experiencias WHERE imagen IS NULL')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM establecimientos WHERE imagen IS NULL')).toBe(0);
    });

    it('volver a correr «up» no cambia nada', async () => {
      const antes = await contar(A!.pool, 'SELECT count(DISTINCT imagen) AS n FROM productos');
      await migrar(A!.pool, 'up', TODAS);
      expect(await contar(A!.pool, 'SELECT count(DISTINCT imagen) AS n FROM productos')).toBe(antes);
    });
  });

  describe('B · base nueva con demostración', () => {
    it('aplica 0001 a 0106 en orden de archivo y deja todo con foto', async () => {
      await migrar(B!.pool, 'up', TODAS);
      const v = await versiones(B!.pool);
      expect(v.at(-1)).toBe('0106');
      expect(v).toContain('0006');
      await comprobarFotos(B!.pool);
    });

    it('la 0106 se revierte (deja sin foto solo lo suyo) y se puede volver a aplicar', async () => {
      // Una foto distinta de las de la demostración (de un usuario real) sobrevive a la reversión.
      await consultar(B!.pool, `UPDATE productos SET imagen = $1 WHERE id = (SELECT id FROM productos WHERE nombre = 'Huevo AA' ORDER BY id LIMIT 1)`, [FOTO_PROPIA]);

      await migrar(B!.pool, 'down', TODAS);
      expect((await versiones(B!.pool)).at(-1)).toBe('0105');
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM productos WHERE imagen IS NOT NULL')).toBe(1);
      expect(await contar(B!.pool, `SELECT count(*) AS n FROM productos WHERE imagen = $1`, [FOTO_PROPIA])).toBe(1);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM establecimientos WHERE imagen IS NOT NULL OR cardinality(galeria) > 0')).toBe(0);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM experiencias WHERE imagen IS NOT NULL OR cardinality(galeria) > 0')).toBe(0);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM profesionales WHERE foto IS NOT NULL')).toBe(0);

      await migrar(B!.pool, 'up', TODAS);
      expect((await versiones(B!.pool)).at(-1)).toBe('0106');
      await comprobarFotos(B!.pool, true);
    });
  });

  describe('C · base nueva sin demostración (INCLUIR_DATOS_DEMO=false)', () => {
    it('omite la 0106: no hay datos que ilustrar y la columna de foto de profesionales existe', async () => {
      await migrar(C!.pool, 'up', SIN_DEMO);
      const v = await versiones(C!.pool);
      expect(v).not.toContain('0106');
      expect(v).toContain('0006');
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM productos')).toBe(0);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM profesionales')).toBe(0);
      expect(
        await contar(C!.pool, `SELECT count(*) AS n FROM information_schema.columns WHERE table_name = 'profesionales' AND column_name = 'foto'`),
      ).toBe(1);
    });
  });
});
