/**
 * Pruebas e2e de las migraciones del carrusel de la portada: 0011 (tablas `portada_config`, `portada_slides` y
 * `portada_slide_imagenes`, y la diapositiva inicial) y 0111 (demostración: foto de la inicial y 3 diapositivas más). Son solo
 * SQL (no levantan Nest) y usan CUATRO bases vacías con nombre propio (`<DB_NAME>_mig_<etiqueta>_<pid>`). Cada escenario aplica
 * una lista cerrada: la «base» (todo lo que existía antes de esta entrega: 0001 a 0010 y 0100 a 0110) más las propias, para
 * no depender de las migraciones que otras entregas agreguen.
 *
 *   A · desplegada: la base con demostración; el administrador alcanza a tocar la portada entre la 0011 y la 0111 (sube una
 *       foto a la inicial y crea una diapositiva propia): la 0111 no pisa nada y agrega las suyas al final; se revierte (solo
 *       lo suyo y sin cambios del administrador) y se vuelve a aplicar; la reversión encadenada pasa por la 0100.down (vacía
 *       las fotos subidas, conserva las diapositivas) y llega hasta quitar la 0011.
 *   B · nueva sin demostración (INCLUIR_DATOS_DEMO=false): la 0011 se aplica (configuración y diapositiva inicial) y la 0111
 *       se omite. Aquí se prueban los CHECK, el UNIQUE diferible y las llaves de las tres tablas.
 *   C · reversión de la 0011 sobre 0001–0010: deja el esquema exactamente como estaba.
 *   D · nueva con demostración: quedan EXACTAMENTE las 4 diapositivas de la demostración; la 0111 respeta el máximo de 10.
 *
 *   npx vitest run --config ./vitest.config.e2e.ts test/migraciones-portada.e2e-spec.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { vi } from 'vitest';
import { ejecutarMigraciones, esMigracionDeDatosDemo, leerMigraciones } from '../src/database/migrador.js';
import type { DatosFotos } from '../src/database/seeds/fotos-sql.js';
import { crearBaseVacia } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

const REFERENCIA = ['0001', '0002', '0003', '0004', '0005', '0006', '0007', '0008', '0009', '0010'];
const BASE = REFERENCIA.concat([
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
  '0110',
]);
const version = (archivo: string): string => archivo.slice(0, 4);
const permitidas =
  (lista: string[]) =>
  (archivo: string): boolean =>
    !lista.includes(version(archivo));
const SOLO_BASE = permitidas(BASE);
const HASTA_0011 = permitidas([...BASE, '0011']);
const TODAS = permitidas([...BASE, '0011', '0111']);
const SIN_DEMO = (a: string): boolean => TODAS(a) || esMigracionDeDatosDemo(a);
const SOLO_REFERENCIA = permitidas(REFERENCIA);
const REFERENCIA_Y_0011 = permitidas([...REFERENCIA, '0011']);

const fotos = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'src', 'database', 'seeds', 'data', 'fotos-demo.json'), 'utf8'),
) as DatosFotos;
const url = (fuente: string): string => fotos.fuentes[fuente].url;

const INICIAL = '749c664f-c88b-5de2-933c-218e844faebe';
const PRODUCCION = '7d0bc654-ee55-5564-9dd7-864d0549a881';
const ASISTENCIA = '408ce0b4-745b-5213-b7d5-48a2801a282c';
const TRANSPORTE = '14e5a71b-67c6-5d82-b965-5111f9d5130a';
const TEXTO_INICIAL =
  'Insumos, asistencia técnica, experiencias y transporte del campo colombiano. Compara por costo total: precio más envío hasta tu finca.';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);

interface FilaSlide {
  id: string;
  orden: number;
  titulo: string;
  titulo_destacado: string | null;
  descripcion: string;
  texto_boton: string | null;
  enlace_boton: string | null;
  imagen: string | null;
  activo: boolean;
}

/** Las 4 diapositivas que deja la demostración en una base nueva. */
const DEMO: FilaSlide[] = [
  {
    id: INICIAL,
    orden: 1,
    titulo: 'Todo para tu finca,',
    titulo_destacado: 'en un solo lugar',
    descripcion: TEXTO_INICIAL,
    texto_boton: null,
    enlace_boton: null,
    imagen: url('f62e301cfee'),
    activo: true,
  },
  {
    id: PRODUCCION,
    orden: 2,
    titulo: 'Impulsa tu producción',
    titulo_destacado: 'con lo mejor del campo',
    descripcion: 'Encuentra insumos, maquinaria y aliados para hacer crecer tu finca.',
    texto_boton: 'Explorar productos',
    enlace_boton: '/buscar',
    imagen: url('f59d1261240'),
    activo: true,
  },
  {
    id: ASISTENCIA,
    orden: 3,
    titulo: 'Asistencia técnica',
    titulo_destacado: 'para tu finca',
    descripcion: 'Veterinarios, agrónomos y zootecnistas de tu región, con su tarifa y su cobertura.',
    texto_boton: 'Ver profesionales',
    enlace_boton: '/profesionales',
    imagen: url('fc1c04dd9a5'),
    activo: true,
  },
  {
    id: TRANSPORTE,
    orden: 4,
    titulo: 'Transporte para tu carga',
    titulo_destacado: 'del campo a tu destino',
    descripcion: 'Fletes de ganado, cosecha y maquinaria con transportadores que cubren tu municipio.',
    texto_boton: 'Pedir un flete',
    enlace_boton: '/transporte',
    imagen: url('f1f622478ac'),
    activo: true,
  },
];
const SOLO_INICIAL: FilaSlide = { ...DEMO[0], imagen: null };

const A = await crearBaseVacia('portadaa');
const B = await crearBaseVacia('portadab');
const C = await crearBaseVacia('portadac');
const D = await crearBaseVacia('portadad');
if (!A || !B || !C || !D) {
  // oxlint-disable-next-line no-console
  console.warn(
    '\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de las migraciones 0011 y 0111.\n',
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
const existe = async (pool: Pool, objeto: string): Promise<boolean> =>
  (await consultar<{ t: string | null }>(pool, 'SELECT to_regclass($1)::text AS t', [objeto]))[0].t !== null;
const slides = (pool: Pool): Promise<FilaSlide[]> =>
  consultar<FilaSlide>(
    pool,
    `SELECT id, orden, titulo, titulo_destacado, descripcion, texto_boton, enlace_boton, imagen, activo
       FROM portada_slides ORDER BY orden`,
  );
const config = (pool: Pool) =>
  consultar<{ id: number; intervalo_segundos: number; autoplay: boolean }>(
    pool,
    'SELECT id, intervalo_segundos, autoplay FROM portada_config',
  );

/** Código de error de PostgreSQL de una sentencia (o `null` si se aceptó). */
async function codigo(pool: Pool | PoolClient, texto: string, parametros: unknown[] = []): Promise<string | null> {
  try {
    await pool.query(texto, parametros);
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? 'desconocido';
  }
}

/** Todo el esquema `public` que la 0011 podría tocar: objetos, columnas, restricciones y triggers. */
async function esquema(pool: Pool): Promise<unknown> {
  return {
    objetos: await consultar(
      pool,
      `SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' ORDER BY c.relname`,
    ),
    columnas: await consultar(
      pool,
      `SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`,
    ),
    restricciones: await consultar(
      pool,
      `SELECT conrelid::regclass::text AS tabla, conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2`,
    ),
    triggers: await consultar(
      pool,
      `SELECT tgrelid::regclass::text AS tabla, tgname FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1, 2`,
    ),
  };
}

describe.skipIf(!A || !B || !C || !D)('migraciones 0011 y 0111 · carrusel de la portada (e2e, bases vacías)', () => {
  afterAll(async () => {
    await Promise.all([A?.destruir(), B?.destruir(), C?.destruir(), D?.destruir()]);
  });

  describe('A · base desplegada (con demostración) + 0011 + 0111', () => {
    const PROPIA = '11111111-1111-4111-8111-111111111111';

    it('antes de la 0011 no existe ninguna tabla del carrusel', async () => {
      await migrar(A!.pool, 'up', SOLO_BASE);
      expect(await versiones(A!.pool)).toEqual([...BASE].sort());
      for (const t of ['portada_config', 'portada_slides', 'portada_slide_imagenes'])
        expect(await existe(A!.pool, `public.${t}`), t).toBe(false);
    }, 120_000);

    it('la 0011 crea las tablas con la configuración por defecto y SOLO la diapositiva inicial (sin foto ni botón)', async () => {
      await migrar(A!.pool, 'up', HASTA_0011);
      expect((await versiones(A!.pool)).at(-1)).toBe('0110');
      expect(await versiones(A!.pool)).toContain('0011');
      expect(await config(A!.pool)).toEqual([{ id: 1, intervalo_segundos: 6, autoplay: true }]);
      expect(await slides(A!.pool)).toEqual([SOLO_INICIAL]);
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM portada_slide_imagenes')).toBe(0);
      expect(await existe(A!.pool, 'public.portada_slide_imagenes_version_seq')).toBe(true);
      // Los bytes se guardan fuera de línea y sin comprimir.
      const [almacen] = await consultar<{ attstorage: string }>(
        A!.pool,
        `SELECT attstorage FROM pg_attribute WHERE attrelid = 'public.portada_slide_imagenes'::regclass AND attname = 'datos'`,
      );
      expect(almacen.attstorage).toBe('e');
    });

    it('la 0111 no pisa los cambios del administrador: agrega sus 3 diapositivas al final y no tapa la foto subida', async () => {
      // El administrador sube una foto a la inicial y crea una diapositiva propia antes de que corra la 0111.
      await consultar(
        A!.pool,
        `INSERT INTO portada_slide_imagenes (slide_id, tipo, datos) VALUES ($1, 'image/png', $2)`,
        [INICIAL, PNG],
      );
      await consultar(
        A!.pool,
        `INSERT INTO portada_slides (id, orden, titulo, activo) VALUES ($1, 2, 'Feria ganadera', false)`,
        [PROPIA],
      );

      await migrar(A!.pool, 'up', TODAS);
      expect((await versiones(A!.pool)).at(-1)).toBe('0111');
      const lista = await slides(A!.pool);
      expect(lista.map((s) => [s.id, s.orden])).toEqual([
        [INICIAL, 1],
        [PROPIA, 2],
        [PRODUCCION, 3],
        [ASISTENCIA, 4],
        [TRANSPORTE, 5],
      ]);
      // La inicial tiene foto subida: el enlace de demostración no se pone.
      expect(lista[0]).toEqual(SOLO_INICIAL);
      expect(lista.slice(2)).toEqual(DEMO.slice(1).map((s, i) => ({ ...s, orden: 3 + i })));
      expect(lista[1]).toMatchObject({ titulo: 'Feria ganadera', activo: false, imagen: null });
    });

    it('volver a correr «up» no cambia nada', async () => {
      const antes = await slides(A!.pool);
      await migrar(A!.pool, 'up', TODAS);
      expect(await slides(A!.pool)).toEqual(antes);
    });

    it('revertir la 0111 quita solo lo suyo sin cambios (no lo editado ni lo propio), numera 1..n y se puede volver a aplicar', async () => {
      await consultar(A!.pool, `UPDATE portada_slides SET titulo = 'Asesoría técnica' WHERE id = $1`, [ASISTENCIA]);
      await migrar(A!.pool, 'down', TODAS);
      expect(await versiones(A!.pool)).not.toContain('0111');
      let lista = await slides(A!.pool);
      expect(lista.map((s) => [s.id, s.orden])).toEqual([
        [INICIAL, 1],
        [PROPIA, 2],
        [ASISTENCIA, 3],
      ]);
      expect(lista[2].titulo).toBe('Asesoría técnica');
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM portada_slide_imagenes')).toBe(1);

      await migrar(A!.pool, 'up', TODAS);
      lista = await slides(A!.pool);
      expect(lista.map((s) => [s.id, s.orden])).toEqual([
        [INICIAL, 1],
        [PROPIA, 2],
        [ASISTENCIA, 3],
        [PRODUCCION, 4],
        [TRANSPORTE, 5],
      ]);
      expect(lista[2].titulo).toBe('Asesoría técnica');
    });

    it('la reversión encadenada pasa por la 0100.down (vacía las fotos subidas, conserva las diapositivas) y quita la 0011', async () => {
      for (let i = 0; i < 30 && (await versiones(A!.pool)).includes('0100'); i++) await migrar(A!.pool, 'down', TODAS);
      expect(await versiones(A!.pool)).toEqual([...REFERENCIA, '0011'].sort());
      expect(await contar(A!.pool, 'SELECT count(*) AS n FROM portada_slide_imagenes')).toBe(0);
      expect((await slides(A!.pool)).map((s) => s.id)).toEqual([INICIAL, PROPIA, ASISTENCIA]);
      expect(await config(A!.pool)).toEqual([{ id: 1, intervalo_segundos: 6, autoplay: true }]);

      await migrar(A!.pool, 'down', TODAS);
      expect((await versiones(A!.pool)).at(-1)).toBe('0010');
      for (const t of [
        'portada_config',
        'portada_slides',
        'portada_slide_imagenes',
        'portada_slide_imagenes_version_seq',
      ])
        expect(await existe(A!.pool, `public.${t}`), t).toBe(false);
    }, 120_000);
  });

  describe('B · base nueva sin demostración', () => {
    it('aplica la 0011 y omite la 0111: configuración por defecto y solo la diapositiva inicial, sin foto', async () => {
      await migrar(B!.pool, 'up', SIN_DEMO);
      const v = await versiones(B!.pool);
      expect(v).toContain('0011');
      expect(v).not.toContain('0111');
      expect(v).not.toContain('0100');
      expect(await config(B!.pool)).toEqual([{ id: 1, intervalo_segundos: 6, autoplay: true }]);
      expect(await slides(B!.pool)).toEqual([SOLO_INICIAL]);
    }, 60_000);

    it('con INCLUIR_DATOS_DEMO=false el migrador real omite la 0111 y aplica la 0011', async () => {
      const antes = process.env.INCLUIR_DATOS_DEMO;
      try {
        process.env.INCLUIR_DATOS_DEMO = 'false';
        let v = (await leerMigraciones()).map((m) => m.version);
        expect(v).toContain('0011');
        expect(v).not.toContain('0111');
        process.env.INCLUIR_DATOS_DEMO = 'true';
        v = (await leerMigraciones()).map((m) => m.version);
        expect(v).toContain('0111');
      } finally {
        if (antes === undefined) delete process.env.INCLUIR_DATOS_DEMO;
        else process.env.INCLUIR_DATOS_DEMO = antes;
      }
    });

    it('configuración: una sola fila (id = 1) e intervalo de 3 a 30 segundos', async () => {
      const poner = (n: number) =>
        codigo(B!.pool, 'UPDATE portada_config SET intervalo_segundos = $1 WHERE id = 1', [n]);
      expect(await poner(2)).toBe('23514');
      expect(await poner(31)).toBe('23514');
      expect(await poner(30)).toBeNull();
      expect(await poner(3)).toBeNull();
      expect(await codigo(B!.pool, 'INSERT INTO portada_config (id) VALUES (2)')).toBe('23514');
      expect(await codigo(B!.pool, 'INSERT INTO portada_config (id) VALUES (1)')).toBe('23505');
      await consultar(B!.pool, 'UPDATE portada_config SET intervalo_segundos = 6 WHERE id = 1');
    });

    it('diapositivas: CHECK de textos, botón completo, enlace (ruta interna o http/https), foto por enlace y orden 1..10', async () => {
      const campo = (columna: string, valor: unknown) =>
        codigo(B!.pool, `UPDATE portada_slides SET ${columna} = $1 WHERE id = $2`, [valor, INICIAL]);
      expect(await campo('titulo', '')).toBe('23514');
      expect(await campo('titulo', ' Con espacios')).toBe('23514');
      expect(await campo('titulo', 'a'.repeat(81))).toBe('23514');
      expect(await campo('titulo', 'a'.repeat(80))).toBeNull();
      expect(await campo('titulo_destacado', '')).toBe('23514');
      expect(await campo('titulo_destacado', 'b'.repeat(61))).toBe('23514');
      expect(await campo('titulo_destacado', 'b'.repeat(60))).toBeNull();
      expect(await campo('titulo_destacado', null)).toBeNull();
      expect(await campo('descripcion', null)).toBe('23502');
      expect(await campo('descripcion', 'c'.repeat(241))).toBe('23514');
      expect(await campo('descripcion', '')).toBeNull();
      expect(await campo('imagen', 'ftp://zuagro.co/foto.jpg')).toBe('23514');
      expect(await campo('imagen', '/api/v1/portada/slides/x/imagen?v=1')).toBe('23514');
      expect(await campo('imagen', `https://zuagro.co/${'a'.repeat(483)}`)).toBe('23514');
      expect(await campo('imagen', `https://zuagro.co/${'a'.repeat(482)}`)).toBeNull();
      expect(await campo('orden', 0)).toBe('23514');
      expect(await campo('orden', 11)).toBe('23514');

      // Botón: los dos o ninguno.
      expect(await campo('texto_boton', 'Ver')).toBe('23514');
      const boton = (texto: string | null, enlace: string | null) =>
        codigo(B!.pool, 'UPDATE portada_slides SET texto_boton = $1, enlace_boton = $2 WHERE id = $3', [
          texto,
          enlace,
          INICIAL,
        ]);
      for (const enlace of [
        '/buscar?q=huevo',
        '/profesionales',
        '/',
        'https://zuagro.co/blog',
        'http://localhost:4200/x',
      ])
        expect(await boton('Ver', enlace), enlace).toBeNull();
      for (const enlace of ['//evil.com', '/\\evil.com', '/a\\b', 'buscar', '/con espacio', 'javascript:alert(1)', ''])
        expect(await boton('Ver', enlace), enlace).toBe('23514');
      expect(await boton('Ver', `/${'a'.repeat(300)}`)).toBe('23514');
      expect(await boton('d'.repeat(31), '/buscar')).toBe('23514');
      expect(await boton('', '/buscar')).toBe('23514');
      expect(await boton(null, null)).toBeNull();
      await consultar(
        B!.pool,
        `UPDATE portada_slides SET titulo = 'Todo para tu finca,', titulo_destacado = 'en un solo lugar', descripcion = $2,
                imagen = NULL
          WHERE id = $1`,
        [INICIAL, TEXTO_INICIAL],
      );
      expect(await slides(B!.pool)).toEqual([SOLO_INICIAL]);
    });

    it('orden único y DIFERIBLE: dos filas no comparten posición, pero un solo UPDATE puede permutarlas; máximo 10', async () => {
      const otra = '22222222-2222-4222-8222-222222222222';
      expect(
        await codigo(B!.pool, `INSERT INTO portada_slides (id, orden, titulo) VALUES ($1, 1, 'Otra')`, [otra]),
      ).toBe('23505');
      await consultar(B!.pool, `INSERT INTO portada_slides (id, orden, titulo) VALUES ($1, 2, 'Otra')`, [otra]);
      // Fila por fila chocaría (1 → 2 mientras la otra sigue en 2); el UNIQUE diferible se comprueba al final de la sentencia.
      expect(await codigo(B!.pool, 'UPDATE portada_slides SET orden = 3 - orden')).toBeNull();
      expect((await slides(B!.pool)).map((s) => s.id)).toEqual([otra, INICIAL]);
      await consultar(B!.pool, 'UPDATE portada_slides SET orden = 3 - orden');

      for (let orden = 3; orden <= 10; orden++)
        await consultar(B!.pool, `INSERT INTO portada_slides (orden, titulo) VALUES ($1, 'Relleno')`, [orden]);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM portada_slides')).toBe(10);
      // No cabe una undécima: toda posición libre está fuera de 1..10.
      expect(await codigo(B!.pool, `INSERT INTO portada_slides (orden, titulo) VALUES (11, 'Sobra')`)).toBe('23514');
      await consultar(B!.pool, `DELETE FROM portada_slides WHERE id <> $1`, [INICIAL]);
    });

    it('fotos subidas: tipo, tamaño (1 byte a 2 MB), una por diapositiva, versión de la secuencia y las llaves foráneas', async () => {
      const insertar = (slide: string, tipo: string, datos: Buffer) =>
        codigo(B!.pool, 'INSERT INTO portada_slide_imagenes (slide_id, tipo, datos) VALUES ($1, $2, $3)', [
          slide,
          tipo,
          datos,
        ]);
      expect(await insertar(INICIAL, 'image/gif', PNG)).toBe('23514');
      expect(await insertar(INICIAL, 'image/svg+xml', PNG)).toBe('23514');
      expect(await insertar(INICIAL, 'image/png', Buffer.alloc(0))).toBe('23514');
      expect(await insertar(INICIAL, 'image/png', Buffer.alloc(2 * 1024 * 1024 + 1))).toBe('23514');
      expect(await insertar('00000000-0000-4000-8000-000000000000', 'image/png', PNG)).toBe('23503');
      expect(await insertar(INICIAL, 'image/png', Buffer.alloc(2 * 1024 * 1024, 1))).toBeNull();
      expect(await insertar(INICIAL, 'image/jpeg', PNG)).toBe('23505');

      // La versión sale de la secuencia: borrar y volver a subir no repite la anterior.
      const versionDe = async () =>
        (
          await consultar<{ version: number }>(
            B!.pool,
            'SELECT version FROM portada_slide_imagenes WHERE slide_id = $1',
            [INICIAL],
          )
        )[0].version;
      const primera = await versionDe();
      await consultar(B!.pool, 'DELETE FROM portada_slide_imagenes WHERE slide_id = $1', [INICIAL]);
      await consultar(
        B!.pool,
        `INSERT INTO portada_slide_imagenes (slide_id, tipo, datos) VALUES ($1, 'image/png', $2)`,
        [INICIAL, PNG],
      );
      expect(await versionDe()).toBeGreaterThan(primera);

      // Borrar al administrador deja la foto sin autor (SET NULL); borrar la diapositiva borra su foto (CASCADE).
      const temporal = '33333333-3333-4333-8333-333333333333';
      await consultar(B!.pool, `INSERT INTO portada_slides (id, orden, titulo) VALUES ($1, 2, 'Temporal')`, [temporal]);
      const [{ id: usuario }] = await consultar<{ id: string }>(
        B!.pool,
        `INSERT INTO usuarios (nombre, email, telefono, password_hash, municipio_id)
         SELECT 'Admin temporal', 'admin.temporal@prueba.test', '+57 300 000 0000', 'x', id FROM municipios LIMIT 1 RETURNING id`,
      );
      await consultar(
        B!.pool,
        `INSERT INTO portada_slide_imagenes (slide_id, tipo, datos, actualizado_por) VALUES ($1, 'image/png', $2, $3)`,
        [temporal, PNG, usuario],
      );
      await consultar(B!.pool, 'DELETE FROM usuarios WHERE id = $1', [usuario]);
      expect(
        await contar(
          B!.pool,
          'SELECT count(*) AS n FROM portada_slide_imagenes WHERE slide_id = $1 AND actualizado_por IS NULL',
          [temporal],
        ),
      ).toBe(1);
      await consultar(B!.pool, 'DELETE FROM portada_slides WHERE id = $1', [temporal]);
      expect(await contar(B!.pool, 'SELECT count(*) AS n FROM portada_slide_imagenes')).toBe(1); // la de la inicial
    });
  });

  describe('C · reversión de la 0011', () => {
    it('deja el esquema exactamente como estaba, y se puede volver a aplicar', async () => {
      await migrar(C!.pool, 'up', SOLO_REFERENCIA);
      const antes = await esquema(C!.pool);

      await migrar(C!.pool, 'up', REFERENCIA_Y_0011);
      expect((await versiones(C!.pool)).at(-1)).toBe('0011');
      await consultar(
        C!.pool,
        `INSERT INTO portada_slide_imagenes (slide_id, tipo, datos) VALUES ($1, 'image/png', $2)`,
        [INICIAL, PNG],
      );

      await migrar(C!.pool, 'down', REFERENCIA_Y_0011);
      expect((await versiones(C!.pool)).at(-1)).toBe('0010');
      expect(await esquema(C!.pool)).toEqual(antes);

      await migrar(C!.pool, 'up', REFERENCIA_Y_0011);
      expect(await slides(C!.pool)).toEqual([SOLO_INICIAL]);
      expect(await contar(C!.pool, 'SELECT count(*) AS n FROM portada_slide_imagenes')).toBe(0);
    }, 60_000);
  });

  describe('D · base nueva con demostración', () => {
    it('quedan EXACTAMENTE las 4 diapositivas de la demostración, con foto, en orden y activas', async () => {
      await migrar(D!.pool, 'up', TODAS);
      expect((await versiones(D!.pool)).at(-1)).toBe('0111');
      expect(await slides(D!.pool)).toEqual(DEMO);
      expect(await config(D!.pool)).toEqual([{ id: 1, intervalo_segundos: 6, autoplay: true }]);
    }, 120_000);

    it('la 0111 respeta el máximo de 10: con 9 diapositivas solo agrega una', async () => {
      await migrar(D!.pool, 'down', TODAS);
      expect(await slides(D!.pool)).toEqual([SOLO_INICIAL]);
      for (let orden = 2; orden <= 9; orden++)
        await consultar(D!.pool, `INSERT INTO portada_slides (orden, titulo) VALUES ($1, 'Propia')`, [orden]);
      await migrar(D!.pool, 'up', TODAS);
      const lista = await slides(D!.pool);
      expect(lista).toHaveLength(10);
      expect(lista[9]).toEqual({ ...DEMO[1], orden: 10 });
      expect(lista.map((s) => s.id)).not.toContain(ASISTENCIA);
      expect(lista[0]).toEqual(DEMO[0]);
    });
  });
});
