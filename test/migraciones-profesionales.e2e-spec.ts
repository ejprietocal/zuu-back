/**
 * Pruebas e2e de las migraciones de profesionales (Entrega 2A): 0003 (esquema + relleno + trigger), 0101 (el mismo relleno
 * después de la 0100 congelada) y la reversión en cadena. Son solo SQL (no levantan Nest) y usan TRES bases vacías con
 * nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`), una por escenario:
 *
 *   A · desplegada: lo que hay hoy en Easypanel (0001, 0002 y 0100) y sobre eso se aplica la 0003 y después la 0101.
 *   B · nueva con demostración: 0001, 0002, 0003, 0100 y 0101 en orden de archivo.
 *   C · nueva sin demostración: 0001, 0002 y 0003.
 *
 * El `excluir` es EXPLÍCITO y no depende de `INCLUIR_DATOS_DEMO` (en CI vale `false`, que dejaría sin probar la 0100 y la
 * 0101). Las migraciones largas (la 0100 pesa unos 4,6 MB) van en `beforeAll` con tiempo ampliado.
 *
 *   docker compose up -d && npm run test:e2e
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { vi } from 'vitest';
import { esMigracionDeDatosDemo, ejecutarMigraciones } from '../src/database/migrador.js';
import { crearBaseVacia, esMigracionPosteriorAlDespliegue } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

// Este archivo prueba SOLO la Entrega 2A: las migraciones de Experiencias (0004 y 0102) y el retiro de comisiones (0103) se dejan
// fuera en todos los escenarios (las prueban `migraciones-experiencias.e2e-spec.ts` y `migraciones-comisiones.e2e-spec.ts`).
const EXPERIENCIAS = (a: string): boolean => /^(0004|0005|0006|0102|0103|0104|0105|0106)_/.test(a);
const SIN_2A = (a: string): boolean => /^(0003|0101)_/.test(a) || EXPERIENCIAS(a); // = rama main hoy: 0001, 0002, 0100
const SIN_0101 = (a: string): boolean => a.startsWith('0101_') || EXPERIENCIAS(a); // 0001, 0002, 0003, 0100
const SIN_DEMO = (a: string): boolean => esMigracionDeDatosDemo(a) || EXPERIENCIAS(a); // 0001, 0002, 0003
const TODAS = (a: string): boolean => EXPERIENCIAS(a); // 0001, 0002, 0003, 0100, 0101

const A = await crearBaseVacia('desplegada');
const B = await crearBaseVacia('nueva');
const C = await crearBaseVacia('sindemo');
if (!A || !B || !C) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de migraciones.\n');
  // Un describe omitido no ejecuta su afterAll: se destruye aquí lo que sí se alcanzó a crear.
  await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
}

const SQL_0101 = readFileSync(
  join(import.meta.dirname, '..', 'src', 'database', 'migrations', '0101_profesionales_datos_demo.up.sql'),
  'utf8',
);

/** Las 8 fichas de la 0100 y la especialidad que debe derivarse de su texto histórico. */
const FICHAS_0100: Record<string, string> = {
  '24f82b47-2991-53fd-9bc2-4654a66e4896': 'zootecnia', // Camila Arboleda (verificada)
  '1ce4569b-655a-5b09-abfa-de2f9248e3e8': 'veterinaria', // Natalia Pardo Rivera (verificada)
  'f02bee30-c439-5564-afe9-1404e758bb22': 'agronomia', // Andrés Felipe Cano Ruiz
  '1aa6b81b-49ba-52b7-88d2-c20063a8be76': 'zootecnia', // Marcela Oviedo Gaitán (verificada)
  'a3d5d51f-d223-5a3a-b0c1-7eed9d21a86f': 'agronomia', // Julio César Rivas Peña (verificado)
  'e85309cc-fe29-532c-afef-3dbac3fc2e08': 'piscicultura', // Diana Paola Mora Cárdenas (verificada)
  '0fe351ac-cbfd-5ad1-ad95-d67b6fc52962': 'agronomia', // Esteban Salcedo Pinto
  '7005014e-cf75-5db9-b791-7b2f30371e88': 'veterinaria', // Lucía Hurtado Bernal
};
const CAMILA = '24f82b47-2991-53fd-9bc2-4654a66e4896';
const VERIFICADAS_0100 = [
  CAMILA,
  '1ce4569b-655a-5b09-abfa-de2f9248e3e8',
  '1aa6b81b-49ba-52b7-88d2-c20063a8be76',
  'a3d5d51f-d223-5a3a-b0c1-7eed9d21a86f',
  'e85309cc-fe29-532c-afef-3dbac3fc2e08',
];

/** Estado derivado de la ficha (el mismo `CASE` del contrato, §7). */
const ESTADO_FICHA = `CASE WHEN NOT activo THEN 'desactivada' WHEN verificado THEN 'publicada'
                          WHEN ficha_completa THEN 'en_revision' ELSE 'incompleta' END`;

interface Instantanea {
  profesionales: Record<string, unknown>[];
  servicios: Record<string, unknown>[];
  municipios: Record<string, unknown>[];
}

/** Ejecuta las migraciones con el runner real, en silencio (como `base-desechable.ts`). */
async function migrar(pool: Pool, orden: 'up' | 'down', excluir: (archivo: string) => boolean): Promise<void> {
  const silencio = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    // Las migraciones posteriores al despliegue (0007, 0009, 0107…) tienen sus propias pruebas.
    await ejecutarMigraciones(pool, orden, { excluir: (a) => esMigracionPosteriorAlDespliegue(a) || excluir(a) });
  } finally {
    silencio.mockRestore();
  }
}

const versiones = async (pool: Pool, orden = 'version'): Promise<string[]> =>
  (await consultar<{ version: string }>(pool, `SELECT version FROM schema_migrations ORDER BY ${orden}`)).map(
    (f) => f.version,
  );

const contar = async (pool: Pool, texto: string, parametros: unknown[] = []): Promise<number> =>
  Number((await consultar<{ n: string }>(pool, texto, parametros))[0].n);

const existeTabla = async (pool: Pool, tabla: string): Promise<boolean> =>
  (await consultar<{ r: string | null }>(pool, 'SELECT to_regclass($1)::text AS r', [`public.${tabla}`]))[0].r !== null;

const existeColumna = async (pool: Pool, tabla: string, columna: string): Promise<boolean> =>
  (await contar(
    pool,
    `SELECT count(*) AS n FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
    [tabla, columna],
  )) === 1;

/**
 * Foto comparable de lo que escribe el relleno: todas las columnas de `profesionales` menos las marcas de tiempo de
 * creación y modificación (las filas tocadas las cambian), `servicios` y los municipios de atención. Las horas salen como
 * `HH:MM`, igual que en la API.
 */
async function instantanea(pool: Pool): Promise<Instantanea> {
  const columnas = await consultar<{ column_name: string; data_type: string }>(
    pool,
    `SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profesionales' AND column_name NOT IN ('created_at', 'updated_at')
      ORDER BY column_name`,
  );
  const lista = columnas
    .map((c) =>
      c.data_type.startsWith('time without')
        ? `to_char(${c.column_name}, 'HH24:MI') AS ${c.column_name}`
        : c.column_name,
    )
    .join(', ');
  return {
    profesionales: await consultar(pool, `SELECT ${lista} FROM profesionales ORDER BY id`),
    servicios: await consultar(
      pool,
      `SELECT id, profesional_id, nombre, descripcion, precio, modalidad, unidad, orden, activo
         FROM servicios ORDER BY profesional_id, orden, id`,
    ),
    municipios: await consultar(
      pool,
      'SELECT profesional_id, municipio_id FROM profesional_municipios ORDER BY profesional_id, municipio_id',
    ),
  };
}

describe.skipIf(!A || !B || !C)('Migraciones de profesionales (e2e, bases desechables)', () => {
  /** Foto de la base A tras la 0003 (es la referencia con la que se comparan la 0101 y la base nueva). */
  let S1: Instantanea;

  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir()]);
  });

  describe('base ya desplegada (A): 0001, 0002 y 0100, y después la 0003 y la 0101', () => {
    const conteos = async (): Promise<number[]> => {
      const tablas = ['usuarios', 'profesionales', 'servicios', 'transportadores', 'pedidos'];
      return Promise.all(tablas.map((t) => contar(A!.pool, `SELECT count(*) AS n FROM ${t}`)));
    };

    beforeAll(async () => {
      await migrar(A!.pool, 'up', SIN_2A);
    }, 120_000);

    it('actualización (como Easypanel hoy): la 0003 se aplica sobre una base con la 0100 sin perder filas', async () => {
      // punto de partida = la rama main de hoy
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0100']);
      expect(await existeTabla(A!.pool, 'profesional_contactos')).toBe(false);
      expect(await existeColumna(A!.pool, 'profesionales', 'ficha_completa')).toBe(false);
      const antes = await conteos();
      expect(antes.every((n) => n > 0)).toBe(true);

      await migrar(A!.pool, 'up', SIN_0101);

      expect(await conteos()).toEqual(antes);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0100']);
      expect(await existeTabla(A!.pool, 'profesional_contactos')).toBe(true);
      expect(await existeColumna(A!.pool, 'profesionales', 'ficha_completa')).toBe(true);
    }, 120_000);

    it('actualización: la 0003 deja 5 publicadas y 3 en revisión, con título, especialidad y teléfono derivados del texto histórico', async () => {
      const pool = A!.pool;
      const estados = await consultar<{ estado: string; n: string }>(
        pool,
        `SELECT ${ESTADO_FICHA} AS estado, count(*) AS n FROM profesionales GROUP BY 1 ORDER BY 1`,
      );
      expect(estados.map((e) => [e.estado, Number(e.n)])).toEqual([
        ['en_revision', 3],
        ['publicada', 5],
      ]);

      // especialidad del catálogo derivada del texto libre histórico, y las verificadas siguen siendo las mismas
      const fichas = await consultar<{ id: string; especialidad_codigo: string; verificado: boolean }>(
        pool,
        'SELECT id, especialidad_codigo, verificado FROM profesionales ORDER BY id',
      );
      expect(Object.fromEntries(fichas.map((f) => [f.id, f.especialidad_codigo]))).toEqual(FICHAS_0100);
      expect(
        fichas
          .filter((f) => f.verificado)
          .map((f) => f.id)
          .sort(),
      ).toEqual([...VERIFICADAS_0100].sort());

      // título (parte anterior a « · »), teléfono de la cuenta, disponibilidad y modalidades por defecto
      const f = (
        await consultar<Record<string, unknown>>(pool, 'SELECT * FROM profesionales WHERE id = $1', [CAMILA])
      )[0];
      expect(f).toMatchObject({ titulo: 'Zootecnista', enfoques: ['Nutrición animal'] });
      expect(await contar(pool, "SELECT count(*) AS n FROM profesionales WHERE btrim(titulo) = ''")).toBe(0);
      expect(
        await contar(
          pool,
          `SELECT count(*) AS n FROM profesionales p JOIN usuarios u ON u.id = p.usuario_id
            WHERE p.telefono = btrim(u.telefono) AND p.telefono <> ''`,
        ),
      ).toBe(8);
      expect(
        await contar(
          pool,
          `SELECT count(*) AS n FROM profesionales
            WHERE modalidades = ARRAY['visita', 'virtual'] AND dias_atencion = ARRAY['lun', 'mar', 'mie', 'jue', 'vie']
              AND to_char(hora_inicio, 'HH24:MI') = '08:00' AND to_char(hora_fin, 'HH24:MI') = '17:00'
              AND activo AND recibe_consultas`,
        ),
      ).toBe(8);

      // no se inventan cifras: sin calificar y sin contactos
      expect(
        await contar(pool, 'SELECT count(*) AS n FROM profesionales WHERE calificacion = 0 AND num_calificaciones = 0'),
      ).toBe(8);
      expect(await contar(pool, 'SELECT count(*) AS n FROM profesional_contactos')).toBe(0);

      // las 5 verificadas conservan la fecha de verificación (el `updated_at` que traían); las demás no tienen
      expect(
        await contar(
          pool,
          "SELECT count(*) AS n FROM profesionales WHERE verificado AND verificado_en = timestamptz '2026-01-20 09:00:00-05'",
        ),
      ).toBe(5);
      expect(
        await contar(
          pool,
          'SELECT count(*) AS n FROM profesionales WHERE NOT verificado AND verificado_en IS NOT NULL',
        ),
      ).toBe(0);

      // servicios: 16, con unidad según el nombre y orden secuencial 0…n-1 por ficha
      const unidades = await consultar<{ unidad: string; n: string }>(
        pool,
        'SELECT unidad, count(*) AS n FROM servicios GROUP BY unidad ORDER BY unidad',
      );
      expect(unidades.map((u) => [u.unidad, Number(u.n)])).toEqual([
        ['consulta', 7],
        ['proyecto', 5],
        ['visita', 4],
      ]);
      expect(await contar(pool, 'SELECT count(*) AS n FROM servicios')).toBe(16);
      const ordenes = await consultar<{ orden: number[] }>(
        pool,
        'SELECT array_agg(orden::int ORDER BY orden) AS orden FROM servicios GROUP BY profesional_id',
      );
      for (const { orden } of ordenes) expect(orden).toEqual(orden.map((_, i) => i));

      // un municipio de atención por ficha: el base
      expect(await contar(pool, 'SELECT count(*) AS n FROM profesional_municipios')).toBe(8);
      expect(
        await contar(
          pool,
          `SELECT count(*) AS n FROM profesional_municipios pm JOIN profesionales p ON p.id = pm.profesional_id
            WHERE pm.municipio_id = p.municipio_id`,
        ),
      ).toBe(8);

      S1 = await instantanea(pool);
      expect(S1.profesionales).toHaveLength(8);
      expect(S1.servicios).toHaveLength(16);
      expect(S1.municipios).toHaveLength(8);
    });

    it('actualización: la 0101 posterior es idempotente y no cambia nada', async () => {
      await migrar(A!.pool, 'up', TODAS);
      expect(await versiones(A!.pool)).toEqual(['0001', '0002', '0003', '0100', '0101']);
      expect(await instantanea(A!.pool)).toEqual(S1);

      // ejecutar su texto otra vez (no depende del registro de migraciones) tampoco cambia nada
      await A!.pool.query(SQL_0101);
      expect(await instantanea(A!.pool)).toEqual(S1);
    }, 120_000);
  });

  describe('bases nuevas', () => {
    beforeAll(async () => {
      await Promise.all([migrar(B!.pool, 'up', TODAS), migrar(C!.pool, 'up', SIN_DEMO)]);
    }, 120_000);

    it('base nueva con datos demo: 0001→0002→0003→0100→0101 sin errores y con el mismo estado final que la actualización', async () => {
      // en el orden en que se aplicaron (la 0003 corre ANTES de la 0100: una base con CHECK de tabla fallaría aquí)
      expect(await versiones(B!.pool, 'aplicada_en, version')).toEqual(['0001', '0002', '0003', '0100', '0101']);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM profesionales')).toBe(8);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM profesional_contactos')).toBe(0);
      const estados = await consultar<{ estado: string; n: string }>(
        B!.pool,
        `SELECT ${ESTADO_FICHA} AS estado, count(*) AS n FROM profesionales GROUP BY 1 ORDER BY 1`,
      );
      expect(estados.map((e) => [e.estado, Number(e.n)])).toEqual([
        ['en_revision', 3],
        ['publicada', 5],
      ]);
      expect(await instantanea(B!.pool)).toEqual(S1);
    });

    it('base nueva sin datos demo: solo 0001, 0002 y 0003, sin fichas', async () => {
      expect(await versiones(C!.pool)).toEqual(['0001', '0002', '0003']);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM profesionales')).toBe(0);
      expect(await existeTabla(C!.pool, 'profesional_contactos')).toBe(true);
    });

    it('esquema nuevo: la ficha vacía se inserta con especialidad por defecto y el trigger no deja verificar una ficha incompleta', async () => {
      const pool = B!.pool;
      const [{ id: usuarioId }] = await consultar<{ id: string }>(
        pool,
        `SELECT u.id FROM usuarios u
          WHERE u.municipio_id IS NOT NULL AND btrim(u.telefono) <> ''
            AND NOT EXISTS (SELECT 1 FROM profesionales p WHERE p.usuario_id = u.id)
          ORDER BY u.id LIMIT 1`,
      );

      // «Asegurar la ficha» del contrato (Anexo A.5): funciona porque la 0003 pone DEFAULT '' a `especialidad`
      const asegurar = `INSERT INTO profesionales (usuario_id, municipio_id, telefono)
                        SELECT u.id, u.municipio_id, u.telefono FROM usuarios u WHERE u.id = $1::uuid
                        ON CONFLICT (usuario_id) DO NOTHING`;
      expect((await pool.query(asegurar, [usuarioId])).rowCount).toBe(1);
      expect((await pool.query(asegurar, [usuarioId])).rowCount).toBe(0); // idempotente
      const [ficha] = await consultar<Record<string, unknown>>(
        pool,
        'SELECT * FROM profesionales WHERE usuario_id = $1',
        [usuarioId],
      );
      expect(ficha).toMatchObject({
        especialidad: '',
        especialidad_codigo: null,
        titulo: '',
        ficha_completa: false,
        verificado: false,
        activo: true,
      });

      // el trigger BEFORE UPDATE rechaza lo que rompe I1 e I2 (SQLSTATE 23514, check_violation)
      await expect(
        pool.query('UPDATE profesionales SET verificado = true WHERE id = $1', [ficha.id]),
      ).rejects.toMatchObject({
        code: '23514',
        constraint: 'profesionales_verificado_exige_ficha',
      });
      await expect(
        pool.query('UPDATE profesionales SET ficha_completa = true WHERE id = $1', [ficha.id]),
      ).rejects.toMatchObject({ code: '23514', constraint: 'profesionales_ficha_completa_coherente' });
      expect(
        await contar(
          pool,
          'SELECT count(*) AS n FROM profesionales WHERE id = $1 AND NOT ficha_completa AND NOT verificado',
          [ficha.id],
        ),
      ).toBe(1);

      // con los datos mínimos sí se puede completar y verificar (control positivo)
      await pool.query(
        `UPDATE profesionales
            SET titulo = 'Zootecnista', especialidad_codigo = 'zootecnia', descripcion = 'Acompañamiento técnico en finca.',
                dias_atencion = ARRAY['lun'], ficha_completa = true, verificado = true, verificado_en = now()
          WHERE id = $1`,
        [ficha.id],
      );
      expect(
        await contar(pool, 'SELECT count(*) AS n FROM profesionales WHERE id = $1 AND verificado AND ficha_completa', [
          ficha.id,
        ]),
      ).toBe(1);
    });

    it('reversión en cadena: 0101, 0100 y 0003 se revierten sobre una base completa', async () => {
      const pool = B!.pool;
      // un contacto real, para comprobar que la reversión también vacía los eventos antes de borrar la tabla
      await pool.query(
        `INSERT INTO profesional_contactos (profesional_id, usuario_id, canal)
         SELECT $1, ur.usuario_id, 'telefono'
           FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
          WHERE r.codigo = 'comprador' LIMIT 1`,
        [CAMILA],
      );
      expect(await contar(pool, 'SELECT count(*) AS n FROM profesional_contactos')).toBe(1);

      // La `0100.down` hace TRUNCATE también de las tablas de Experiencias (0004) y de membresías (0005): sin ellas fallaría. Por eso en
      // la cadena se aplican antes la 0004 y la 0005 (sin sus demostraciones, 0102 y 0104) y se revierten entre la 0100 y la 0003.
      await migrar(pool, 'up', (a) => /^(0006|0102|0103|0104|0105|0106)_/.test(a));
      expect(await versiones(pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0100', '0101']);

      // la versión más alta registrada se revierte primero: 0101 (no hace nada), 0100 (vacía los datos de negocio), 0005, 0004 y 0003
      await migrar(pool, 'down', () => false);
      expect(await versiones(pool)).toEqual(['0001', '0002', '0003', '0004', '0005', '0100']);
      await migrar(pool, 'down', () => false);
      expect(await versiones(pool)).toEqual(['0001', '0002', '0003', '0004', '0005']);
      await migrar(pool, 'down', () => false);
      expect(await versiones(pool)).toEqual(['0001', '0002', '0003', '0004']);
      await migrar(pool, 'down', () => false);
      expect(await versiones(pool)).toEqual(['0001', '0002', '0003']);
      expect(await contar(pool, 'SELECT count(*) AS n FROM profesionales')).toBe(0);
      expect(await contar(pool, 'SELECT count(*) AS n FROM profesional_contactos')).toBe(0);
      await migrar(pool, 'down', () => false);

      expect(await versiones(pool)).toEqual(['0001', '0002']);
      expect(await existeTabla(pool, 'profesional_contactos')).toBe(false);
      expect(await existeTabla(pool, 'profesional_municipios')).toBe(false);
      expect(await existeTabla(pool, 'profesionales')).toBe(true);
      expect(await existeColumna(pool, 'profesionales', 'ficha_completa')).toBe(false);
      expect(await contar(pool, 'SELECT count(*) AS n FROM profesionales')).toBe(0);
    }, 120_000);
  });
});
