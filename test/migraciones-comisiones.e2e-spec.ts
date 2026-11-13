/**
 * Pruebas e2e de la migración 0103 (retiro de comisiones y liquidaciones). Son solo SQL (no levantan Nest) y usan DOS
 * bases vacías con nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`):
 *
 *   A · desplegada con demostración: 0001 a 0102 (las tablas de comisiones tienen datos: 790 comisiones y 157 liquidaciones);
 *       sobre eso se aplica la 0103, se revierte (las tablas vuelven VACÍAS) y se revierte toda la cadena hasta la 0100.
 *   B · nueva sin demostración: 0001 a 0004 y 0103 (INCLUIR_DATOS_DEMO=false); además se siembra el juego pequeño para
 *       comprobar que `npm run seed` ya no necesita las tablas de comisiones.
 *
 * El `excluir` es EXPLÍCITO (lista de migraciones permitidas) y no depende de `INCLUIR_DATOS_DEMO` (en CI vale `false`, que
 * dejaría sin probar la 0100) ni de las migraciones que se agreguen después de la 0103.
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { ejecutarMigraciones, esMigracionDeDatosDemo } from '../src/database/migrador.js';
import { sembrar } from '../src/database/seeds/seed-runner.js';
import { crearBaseVacia } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

/** Migraciones que existen hasta el retiro; las posteriores (p. ej. membresías) tienen sus propias pruebas. */
const HASTA_EL_RETIRO = new Set(['0001', '0002', '0003', '0004', '0100', '0101', '0102', '0103']);
const FUERA_DE_ALCANCE = (a: string): boolean => !HASTA_EL_RETIRO.has(a.slice(0, 4));
const SIN_RETIRO = (a: string): boolean => FUERA_DE_ALCANCE(a) || a.startsWith('0103_'); // 0001 a 0102
const CON_RETIRO = FUERA_DE_ALCANCE; // 0001 a 0103
const SIN_DEMO = (a: string): boolean => FUERA_DE_ALCANCE(a) || esMigracionDeDatosDemo(a); // 0001 a 0004 y 0103

const TABLAS_COMISIONES = ['comisiones', 'liquidaciones', 'comision_config'];
const TABLAS_DE_NEGOCIO = ['usuarios', 'aliados', 'productos', 'pedidos', 'pedido_eventos', 'pagos', 'calificaciones'];

const DESCRIPCION_VENDEDOR_ANTES = 'Administra la tienda (aliado): productos, inventario, pedidos y comisiones.';
const DESCRIPCION_VENDEDOR_DESPUES = 'Administra la tienda (aliado): productos, inventario y pedidos.';
const DESCRIPCION_ADMIN_ANTES = 'Equipo de Zu-Agroo: aprueba aliados, configura comisiones y audita operaciones.';
const DESCRIPCION_ADMIN_DESPUES = 'Equipo de Zu-Agroo: aprueba aliados y audita operaciones.';

const A = await crearBaseVacia('comdesplegada');
const B = await crearBaseVacia('comsindemo');
if (!A || !B) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de la migración 0103.\n');
  await Promise.all([A?.destruir(), B?.destruir()]);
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

const existeTabla = async (pool: Pool, tabla: string): Promise<boolean> =>
  (await consultar<{ r: string | null }>(pool, 'SELECT to_regclass($1)::text AS r', [`public.${tabla}`]))[0].r !== null;

const conteos = async (pool: Pool, tablas: string[]): Promise<Record<string, number>> =>
  Object.fromEntries(
    await Promise.all(tablas.map(async (t) => [t, await contar(pool, `SELECT count(*) AS n FROM ${t}`)] as const)),
  );

const permisosDeComisiones = (pool: Pool): Promise<number> =>
  contar(pool, `SELECT count(*) AS n FROM permisos WHERE codigo LIKE 'comisiones.%'`);

const asignacionesDeComisiones = (pool: Pool): Promise<number> =>
  contar(
    pool,
    `SELECT count(*) AS n FROM roles_permisos rp JOIN permisos p ON p.id = rp.permiso_id WHERE p.codigo LIKE 'comisiones.%'`,
  );

const descripcionDe = async (pool: Pool, rol: string): Promise<string> =>
  (await consultar<{ descripcion: string }>(pool, 'SELECT descripcion FROM roles WHERE codigo = $1', [rol]))[0]
    .descripcion;

describe.skipIf(!A || !B)('Migración 0103 · retiro de comisiones (e2e, bases desechables)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir()]);
  });

  describe('base desplegada con demostración (A): 0001 a 0102 y después la 0103', () => {
    let antes: Record<string, number>;

    beforeAll(async () => {
      await migrar(A!.pool, 'up', SIN_RETIRO);
      antes = await conteos(A!.pool, TABLAS_DE_NEGOCIO);
    }, 120_000);

    it('punto de partida: las tablas de comisiones existen y tienen la demostración', async () => {
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101', '0102']);
      for (const t of TABLAS_COMISIONES) expect(await existeTabla(A!.pool, t), t).toBe(true);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM comisiones')).toBe(790);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM liquidaciones')).toBeGreaterThan(100);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM comision_config')).toBeGreaterThan(5);
      expect(await permisosDeComisiones(A!.pool)).toBe(3);
      expect(await asignacionesDeComisiones(A!.pool)).toBe(3);
      expect(await descripcionDe(A!.pool, 'vendedor')).toBe(DESCRIPCION_VENDEDOR_ANTES);
      expect(antes.pedidos).toBe(790);
    });

    it('la 0103 borra las tres tablas, los permisos y las descripciones, sin tocar el resto de los datos', async () => {
      await migrar(A!.pool, 'up', CON_RETIRO);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101', '0102', '0103']);
      for (const t of TABLAS_COMISIONES) expect(await existeTabla(A!.pool, t), t).toBe(false);
      expect(await permisosDeComisiones(A!.pool)).toBe(0);
      expect(await asignacionesDeComisiones(A!.pool)).toBe(0);
      expect(await descripcionDe(A!.pool, 'vendedor')).toBe(DESCRIPCION_VENDEDOR_DESPUES);
      expect(await descripcionDe(A!.pool, 'admin')).toBe(DESCRIPCION_ADMIN_DESPUES);
      // los pedidos y todo lo demás siguen intactos
      expect(await conteos(A!.pool, TABLAS_DE_NEGOCIO)).toEqual(antes);
      // los permisos que no son de comisiones siguen asignados
      expect(
        await contar(
          A!.pool,
          `SELECT count(*) AS n FROM roles_permisos rp JOIN roles r ON r.id = rp.rol_id JOIN permisos p ON p.id = rp.permiso_id
            WHERE r.codigo = 'vendedor' AND p.codigo = 'productos.gestionar'`,
        ),
      ).toBe(1);
    });

    it('un pedido nuevo se puede crear sin tabla de comisiones (ya nada la necesita)', async () => {
      const total = await contar(A!.pool, 'SELECT count(*) AS n FROM pedidos');
      await A!.pool.query(
        `INSERT INTO pedidos (codigo, comprador_id, aliado_id, estado, subtotal, costo_transporte, total, metodo_pago, municipio_entrega_id)
         SELECT 'ZA-2026-9100', (SELECT id FROM usuarios WHERE email = 'carlos@demo.zuagroo.test'), a.id, 'creado', 10000, 0, 10000,
                'transferencia', (SELECT municipio_id FROM usuarios WHERE email = 'carlos@demo.zuagroo.test')
           FROM aliados a WHERE a.estado = 'aprobado' LIMIT 1`,
      );
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM pedidos')).toBe(total + 1);
    });

    it('revertir la 0103 recrea las tres tablas VACÍAS, los permisos y las descripciones', async () => {
      await migrar(A!.pool, 'down', CON_RETIRO);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0100', '0101', '0102']);
      for (const t of TABLAS_COMISIONES) {
        expect(await existeTabla(A!.pool, t), t).toBe(true);
        expect(await contar(A!.pool, `SELECT count(*) AS n FROM ${t}`), t).toBe(0);
      }
      expect(await permisosDeComisiones(A!.pool)).toBe(3);
      expect(await asignacionesDeComisiones(A!.pool)).toBe(3);
      expect(await descripcionDe(A!.pool, 'vendedor')).toBe(DESCRIPCION_VENDEDOR_ANTES);
      expect(await descripcionDe(A!.pool, 'admin')).toBe(DESCRIPCION_ADMIN_ANTES);
      // el trigger updated_at y los CHECK de las tablas recreadas funcionan
      await expect(
        A!.pool.query(`INSERT INTO comision_config (alcance, porcentaje) VALUES ('global', 101)`),
      ).rejects.toThrow(/comision_config/);
      await A!.pool.query(`INSERT INTO comision_config (alcance, porcentaje) VALUES ('global', 3)`);
      const [antesUpdate] = await consultar<{ updated_at: string }>(A!.pool, 'SELECT updated_at FROM comision_config');
      await A!.pool.query(`UPDATE comision_config SET porcentaje = 4`);
      const [despuesUpdate] = await consultar<{ updated_at: string }>(
        A!.pool,
        'SELECT updated_at FROM comision_config',
      );
      expect(new Date(despuesUpdate.updated_at).getTime()).toBeGreaterThanOrEqual(
        new Date(antesUpdate.updated_at).getTime(),
      );
      await A!.pool.query('DELETE FROM comision_config');
    });

    it('la cadena se revierte hasta la 0100 (su TRUNCATE necesita las tablas) y se vuelve a subir completa', async () => {
      // La `0100.down` hace TRUNCATE también de las tablas de membresías (0005): sin ellas fallaría. Se aplica antes (solo ella).
      await migrar(A!.pool, 'up', (a) => !a.startsWith('0005_'));
      for (const esperada of ['0102', '0101', '0100']) {
        const actual = await versiones(A!.pool);
        expect(actual.at(-1)).toBe(esperada);
        await migrar(A!.pool, 'down', CON_RETIRO);
        expect(await versiones(A!.pool)).toEqual(actual.slice(0, -1));
      }
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM pedidos')).toBe(0);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM comisiones')).toBe(0);

      await migrar(A!.pool, 'up', CON_RETIRO);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0100', '0101', '0102', '0103']);
      for (const t of TABLAS_COMISIONES) expect(await existeTabla(A!.pool, t), t).toBe(false);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM pedidos')).toBe(790);
    }, 180_000);
  });

  describe('base nueva sin demostración (B): 0001 a 0004 y 0103', () => {
    beforeAll(async () => {
      await migrar(B!.pool, 'up', SIN_DEMO);
    }, 120_000);

    it('deja el esquema sin tablas de comisiones y sin datos de demostración', async () => {
      expect(await versiones(B!.pool)).toEqual(['0001', '0002', '0003', '0004', '0103']);
      for (const t of TABLAS_COMISIONES) expect(await existeTabla(B!.pool, t), t).toBe(false);
      expect(await permisosDeComisiones(B!.pool)).toBe(0);
      expect(await descripcionDe(B!.pool, 'vendedor')).toBe(DESCRIPCION_VENDEDOR_DESPUES);
      expect(await existeTabla(B!.pool, 'pedidos')).toBe(true);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM usuarios')).toBe(0);
    });

    it('`npm run seed` funciona sin las tablas de comisiones y es idempotente', async () => {
      const silencio = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      try {
        const primera = await sembrar(B!.pool, 4);
        expect(primera).not.toHaveProperty('comisiones');
        expect(primera).not.toHaveProperty('liquidaciones');
        expect(primera).not.toHaveProperty('comision_config');
        expect(primera.pedidos).toBe(10);
        await sembrar(B!.pool, 4);
      } finally {
        silencio.mockRestore();
      }
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM pedidos')).toBe(10);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM usuarios')).toBe(13);
      for (const t of TABLAS_COMISIONES) expect(await existeTabla(B!.pool, t), t).toBe(false);
    }, 120_000);
  });
});
