/**
 * Pruebas e2e de la foto de portada de las categorías: `GET /categorias` (campo `imagen`), `GET /categorias/:slug/imagen`
 * (bytes, cabeceras de caché, ETag/304 y `Cross-Origin-Resource-Policy`) y la administración (`GET /admin/categorias`,
 * `PUT` y `DELETE /admin/categorias/:id/imagen`). Suben y borran fotos, así que corren contra una BASE DESECHABLE con el juego
 * pequeño (`helpers/base-desechable.ts`: sin migraciones de demostración); para tener los enlaces de demostración se aplica a
 * mano el SQL de la `0110_categorias_fotos_datos_demo`. Las fotos de prueba son unos pocos bytes con la cabecera correcta.
 *
 *   docker compose up -d && npx vitest run --config ./vitest.config.e2e.ts test/categorias-imagen.e2e-spec.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { MAX_BYTES_FOTO } from '../src/common/archivos/foto.js';
import type { DatosFotos } from '../src/database/seeds/fotos-sql.js';
import { CatalogoController } from '../src/modules/catalogo/catalogo.controller.js';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';

const base = await crearBaseDesechable('catimagen');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de las fotos de categorías.\n');
}

const RAIZ = join(import.meta.dirname, '..');
const SQL_0110 = readFileSync(
  join(RAIZ, 'src', 'database', 'migrations', '0110_categorias_fotos_datos_demo.up.sql'),
  'utf8',
);
const fotos = JSON.parse(
  readFileSync(join(RAIZ, 'src', 'database', 'seeds', 'data', 'fotos-demo.json'), 'utf8'),
) as DatosFotos;
const enlaceDemo = (slug: string): string => fotos.fuentes[fotos.categorias[slug]].url;

// Fotos mínimas: la cabecera real de cada formato y unos bytes de relleno distintos en cada una.
const png = (relleno = 'a'): Buffer =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`IHDR-png-${relleno}`)]);
const jpeg = (relleno = 'a'): Buffer =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`JFIF-${relleno}`)]);
const webp = (relleno = 'a'): Buffer =>
  Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0x20, 0, 0, 0]),
    Buffer.from('WEBPVP8L'),
    Buffer.from(`webp-${relleno}`),
  ]);

const ISO_CON_ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?[+-]\d{2}:\d{2}$/;
const RUTA_SUBIDA = (slug: string) => new RegExp(`^/api/v1/categorias/${slug}/imagen\\?v=(\\d+)$`);
const SIN_SUBIDA = { imagenTipo: null, imagenBytes: null, imagenActualizadaEn: null };

interface CategoriaAdmin {
  id: string;
  slug: string;
  nombre: string;
  icono: string;
  orden: number;
  imagen: string | null;
  origenImagen: 'subida' | 'enlace' | null;
  imagenTipo: string | null;
  imagenBytes: number | null;
  imagenActualizadaEn: string | null;
}
interface Categoria {
  id: string;
  slug: string;
  nombre: string;
  descripcion: string;
  icono: string;
  imagen: string | null;
}

describe.skipIf(!base)('Foto de portada de las categorías (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });

  const sql = async <T>(texto: string, parametros: unknown[] = []): Promise<T[]> =>
    (await base!.pool.query(texto, parametros)).rows as T[];
  const publicas = async (): Promise<Categoria[]> =>
    (await http.get(`${API}/categorias`).expect(200)).body as Categoria[];
  const publica = async (slug: string): Promise<Categoria> => (await publicas()).find((c) => c.slug === slug)!;
  const admin = async (): Promise<CategoriaAdmin[]> =>
    (await http.get(`${API}/admin/categorias`).set(conToken('admin')).expect(200)).body as CategoriaAdmin[];
  const subir = (slug: string, cuerpo: Buffer, nombre: string, tipo: string, quien = 'admin') =>
    http
      .put(`${API}/admin/categorias/${ids[slug]}/imagen`)
      .set(conToken(quien))
      .attach('archivo', cuerpo, { filename: nombre, contentType: tipo });
  const foto = (slug: string, cabeceras: Record<string, string> = {}) =>
    http.get(`${API}/categorias/${slug}/imagen`).set(cabeceras).responseType('blob'); // cuerpo como Buffer
  const versionDe = (ruta: string | null, slug: string): number => Number(RUTA_SUBIDA(slug).exec(ruta ?? '')?.[1]);
  /** Versiones que fue teniendo la foto subida de avicultura. */
  let v1 = 0;
  let v2 = 0;
  const errorFoto = (mensaje: string) => ({
    codigo: 'VALIDACION_FALLIDA',
    mensaje: 'Revisa la foto.',
    detalles: { archivo: mensaje },
  });

  beforeAll(async () => {
    // Enlaces de demostración (la base desechable no aplica las migraciones `_datos_demo`).
    await base!.pool.query(SQL_0110);
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    tokens.admin = await iniciarSesion(app, 'admin@demo.zuagroo.test');
    tokens.vendedor = await iniciarSesion(app, 'ricardo@san-isidro.demo.zuagroo.test');
    tokens.comprador = await iniciarSesion(app, 'carlos@demo.zuagroo.test');
    for (const f of await sql<{ id: string; slug: string }>('SELECT id, slug FROM categorias')) ids[f.slug] = f.id;
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  describe('estado inicial (enlaces de demostración)', () => {
    it('GET /categorias trae `imagen` con el enlace de demostración tal cual en las 7', async () => {
      const lista = await publicas();
      expect(lista).toHaveLength(7);
      for (const c of lista) {
        expect(Object.keys(c).toSorted()).toEqual(['descripcion', 'icono', 'id', 'imagen', 'nombre', 'slug']);
        expect(c.imagen, c.slug).toBe(enlaceDemo(c.slug));
      }
    });

    it('GET /admin/categorias: en el orden de `orden`, origen «enlace» y sin datos de archivo', async () => {
      const lista = await admin();
      const enBase = await sql<{ slug: string; orden: number }>(
        'SELECT slug, orden FROM categorias ORDER BY orden, nombre',
      );
      expect(lista.map((c) => c.slug)).toEqual(enBase.map((c) => c.slug));
      expect(lista.map((c) => c.orden)).toEqual(enBase.map((c) => c.orden));
      const avicultura = lista.find((c) => c.slug === 'avicultura')!;
      expect(avicultura).toEqual({
        id: ids.avicultura,
        slug: 'avicultura',
        nombre: 'Avicultura',
        icono: 'Egg',
        orden: 1,
        imagen: enlaceDemo('avicultura'),
        origenImagen: 'enlace',
        ...SIN_SUBIDA,
      });
    });

    it('sin foto subida, GET /categorias/:slug/imagen es 404 con el error estándar', async () => {
      const r = await http.get(`${API}/categorias/avicultura/imagen`).expect(404);
      expect(r.body).toEqual({ codigo: 'IMAGEN_NO_ENCONTRADA', mensaje: 'Esta categoría no tiene foto subida.' });
      expect((await http.get(`${API}/categorias/no-existe/imagen`).expect(404)).body.codigo).toBe(
        'CATEGORIA_NO_ENCONTRADA',
      );
      expect((await http.get(`${API}/categorias/Avicultura%00/imagen`).expect(404)).body.codigo).toBe(
        'CATEGORIA_NO_ENCONTRADA',
      );
    });
  });

  describe('subir, servir y reemplazar', () => {
    it('PUT con un PNG: responde la categoría con la foto subida (tipo, peso, fecha) y la ruta con ?v=', async () => {
      const archivo = png('primera');
      const r = await subir('avicultura', archivo, 'gallinas.png', 'image/png').expect(200);
      const c = r.body as CategoriaAdmin;
      expect(c).toMatchObject({
        id: ids.avicultura,
        slug: 'avicultura',
        origenImagen: 'subida',
        imagenTipo: 'image/png',
        imagenBytes: archivo.length,
      });
      expect(c.imagenActualizadaEn).toMatch(ISO_CON_ZONA);
      v1 = versionDe(c.imagen, 'avicultura');
      expect(v1).toBeGreaterThanOrEqual(1);

      // Lo mismo en el listado público y en el del admin; los bytes quedaron en la base con quién los subió.
      expect((await publica('avicultura')).imagen).toBe(`/api/v1/categorias/avicultura/imagen?v=${v1}`);
      expect((await admin()).find((x) => x.slug === 'avicultura')).toEqual(c);
      const [fila] = await sql<{ datos: Buffer; actualizado_por: string; email: string }>(
        `SELECT ci.datos, ci.actualizado_por, u.email FROM categoria_imagenes ci JOIN usuarios u ON u.id = ci.actualizado_por
          WHERE ci.categoria_id = $1`,
        [ids.avicultura],
      );
      expect(fila.datos.equals(archivo)).toBe(true);
      expect(fila.email).toBe('admin@demo.zuagroo.test');
      // El enlace sigue guardado de respaldo (la foto subida tiene prioridad).
      expect(
        (await sql<{ imagen: string }>('SELECT imagen FROM categorias WHERE id = $1', [ids.avicultura]))[0].imagen,
      ).toBe(enlaceDemo('avicultura'));
    });

    it('GET de la foto: bytes, Content-Type, caché de un año, ETag y Cross-Origin-Resource-Policy: cross-origin', async () => {
      const r = await foto('avicultura').expect(200);
      expect(Buffer.compare(r.body as Buffer, png('primera'))).toBe(0);
      expect(r.headers['content-type']).toBe('image/png');
      expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(r.headers['etag']).toBe(`"v${v1}"`);
      expect(r.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      // La versión de la URL no cambia nada del lado del servidor (solo rompe la caché del navegador).
      await foto('avicultura').query({ v: v1 }).expect(200);
      // Las demás rutas siguen con el same-origin de helmet.
      const otra = await http.get(`${API}/categorias`).expect(200);
      expect(otra.headers['cross-origin-resource-policy']).toBe('same-origin');
    });

    it('If-None-Match con la versión actual → 304 sin cuerpo; con otra → 200', async () => {
      const r = await foto('avicultura', { 'If-None-Match': `"v${v1}"` }).expect(304);
      expect((r.body as Buffer).length).toBe(0);
      expect(r.headers['etag']).toBe(`"v${v1}"`);
      expect(r.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      await foto('avicultura', { 'If-None-Match': `W/"v${v1}", "v999999"` }).expect(304);
      await foto('avicultura', { 'If-None-Match': '*' }).expect(304);
      await foto('avicultura', { 'If-None-Match': `"v${v1 + 1000}"` }).expect(200);
    });

    it('reemplazar con un JPEG declarado como application/octet-stream: se guarda como image/jpeg y la versión cambia', async () => {
      const archivo = jpeg('segunda');
      const r = await subir('avicultura', archivo, 'foto.bin', 'application/octet-stream').expect(200);
      expect(r.body).toMatchObject({ origenImagen: 'subida', imagenTipo: 'image/jpeg', imagenBytes: archivo.length });
      v2 = versionDe(r.body.imagen, 'avicultura');
      expect(v2).toBeGreaterThan(v1);
      expect((await publica('avicultura')).imagen).toBe(`/api/v1/categorias/avicultura/imagen?v=${v2}`);

      // Quien tenía la versión vieja recibe la nueva.
      const nueva = await foto('avicultura', { 'If-None-Match': `"v${v1}"` }).expect(200);
      expect(nueva.headers['content-type']).toBe('image/jpeg');
      expect(nueva.headers['etag']).toBe(`"v${v2}"`);
      expect(Buffer.compare(nueva.body as Buffer, archivo)).toBe(0);
      expect(
        await sql('SELECT categoria_id FROM categoria_imagenes WHERE categoria_id = $1', [ids.avicultura]),
      ).toHaveLength(1);
    });

    it('un WebP declarado como image/png se guarda como image/webp (manda el contenido, no la cabecera)', async () => {
      const archivo = webp('ganado');
      const r = await subir('ganaderia', archivo, 'vacas.png', 'image/png').expect(200);
      expect(r.body).toMatchObject({ slug: 'ganaderia', origenImagen: 'subida', imagenTipo: 'image/webp' });
      const servida = await foto('ganaderia').expect(200);
      expect(servida.headers['content-type']).toBe('image/webp');
      expect(Buffer.compare(servida.body as Buffer, archivo)).toBe(0);
    });

    it('acepta una foto de exactamente 2 MB', async () => {
      const archivo = Buffer.concat([png('dos-megas'), Buffer.alloc(MAX_BYTES_FOTO - png('dos-megas').length)]);
      const r = await subir('maquinaria', archivo, 'tractor.png', 'image/png').expect(200);
      expect(r.body).toMatchObject({ imagenTipo: 'image/png', imagenBytes: MAX_BYTES_FOTO });
    });
  });

  describe('rechazos (nada cambia)', () => {
    let antes: CategoriaAdmin;
    beforeAll(async () => {
      antes = (await admin()).find((c) => c.slug === 'avicultura')!;
      expect(antes.origenImagen).toBe('subida');
    });
    afterAll(async () => {
      expect((await admin()).find((c) => c.slug === 'avicultura')).toEqual(antes);
    });

    it('un .txt renombrado a .jpg (y declarado image/jpeg) → «Sube una foto JPG, PNG o WebP»', async () => {
      const r = await subir('avicultura', Buffer.from('esto no es una foto\n'), 'foto.jpg', 'image/jpeg').expect(400);
      expect(r.body).toEqual(errorFoto('Sube una foto JPG, PNG o WebP'));
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
      expect((await subir('avicultura', svg, 'logo.svg', 'image/svg+xml').expect(400)).body).toEqual(
        errorFoto('Sube una foto JPG, PNG o WebP'),
      );
    });

    it('más de 2 MB → «La foto pesa más de 2 MB» (400, el límite de multer corta la subida)', async () => {
      const grande = Buffer.concat([png('grande'), Buffer.alloc(MAX_BYTES_FOTO)]);
      const r = await subir('avicultura', grande, 'grande.png', 'image/png').expect(400);
      expect(r.body).toEqual(errorFoto('La foto pesa más de 2 MB'));
    });

    it('sin archivo → «Falta la foto» (sin cuerpo, JSON, solo campos de texto o archivo vacío)', async () => {
      const ruta = `${API}/admin/categorias/${ids.avicultura}/imagen`;
      expect((await http.put(ruta).set(conToken('admin')).expect(400)).body).toEqual(errorFoto('Falta la foto'));
      expect((await http.put(ruta).set(conToken('admin')).send({ archivo: 'x' }).expect(400)).body).toEqual(
        errorFoto('Falta la foto'),
      );
      expect((await http.put(ruta).set(conToken('admin')).field('nombre', 'foto').expect(400)).body).toEqual(
        errorFoto('Falta la foto'),
      );
      expect((await subir('avicultura', Buffer.alloc(0), 'vacia.png', 'image/png').expect(400)).body).toEqual(
        errorFoto('Falta la foto'),
      );
    });

    it('el archivo en otro campo, o dos archivos → VALIDACION_FALLIDA en `archivo`', async () => {
      const ruta = `${API}/admin/categorias/${ids.avicultura}/imagen`;
      const otroCampo = await http
        .put(ruta)
        .set(conToken('admin'))
        .attach('foto', png(), { filename: 'a.png', contentType: 'image/png' })
        .expect(400);
      expect(otroCampo.body).toEqual(errorFoto('Sube una sola foto, en el campo archivo'));
      const dos = await http
        .put(ruta)
        .set(conToken('admin'))
        .attach('archivo', png('uno'), { filename: 'a.png', contentType: 'image/png' })
        .attach('archivo', png('dos'), { filename: 'b.png', contentType: 'image/png' })
        .expect(400);
      expect(dos.body).toEqual(errorFoto('Sube una sola foto, en el campo archivo'));
    });

    it('categoría inexistente o id que no es UUID → 404 CATEGORIA_NO_ENCONTRADA', async () => {
      const otra = '00000000-0000-4000-8000-000000000000';
      for (const id of [otra, 'avicultura']) {
        const r = await http
          .put(`${API}/admin/categorias/${id}/imagen`)
          .set(conToken('admin'))
          .attach('archivo', png(), { filename: 'a.png', contentType: 'image/png' })
          .expect(404);
        expect(r.body).toEqual({ codigo: 'CATEGORIA_NO_ENCONTRADA', mensaje: 'La categoría no existe.' });
        await http.delete(`${API}/admin/categorias/${id}/imagen`).set(conToken('admin')).expect(404);
      }
    });

    it('sin sesión → 401; comprador o vendedor → 403 (listar, subir y quitar)', async () => {
      const ruta = `${API}/admin/categorias/${ids.avicultura}/imagen`;
      expect((await http.get(`${API}/admin/categorias`).expect(401)).body.codigo).toBe('NO_AUTENTICADO');
      expect(
        (await http.put(ruta).attach('archivo', png(), { filename: 'a.png', contentType: 'image/png' }).expect(401))
          .body.codigo,
      ).toBe('NO_AUTENTICADO');
      expect((await http.delete(ruta).expect(401)).body.codigo).toBe('NO_AUTENTICADO');
      for (const quien of ['comprador', 'vendedor']) {
        expect((await http.get(`${API}/admin/categorias`).set(conToken(quien)).expect(403)).body.codigo).toBe(
          'SIN_PERMISO',
        );
        expect((await subir('avicultura', png('intruso'), 'a.png', 'image/png', quien).expect(403)).body.codigo).toBe(
          'SIN_PERMISO',
        );
        expect((await http.delete(ruta).set(conToken(quien)).expect(403)).body.codigo).toBe('SIN_PERMISO');
      }
    });
  });

  describe('quitar la foto', () => {
    it('DELETE quita la foto subida Y el enlace; es idempotente', async () => {
      const ruta = `${API}/admin/categorias/${ids.avicultura}/imagen`;
      const r = await http.delete(ruta).set(conToken('admin')).expect(200);
      const esperado = {
        id: ids.avicultura,
        slug: 'avicultura',
        nombre: 'Avicultura',
        icono: 'Egg',
        orden: 1,
        imagen: null,
        origenImagen: null,
        ...SIN_SUBIDA,
      };
      expect(r.body).toEqual(esperado);
      expect((await http.delete(ruta).set(conToken('admin')).expect(200)).body).toEqual(esperado);

      expect((await publica('avicultura')).imagen).toBeNull();
      expect((await http.get(`${API}/categorias/avicultura/imagen`).expect(404)).body.codigo).toBe(
        'IMAGEN_NO_ENCONTRADA',
      );
      expect(await sql('SELECT 1 FROM categoria_imagenes WHERE categoria_id = $1', [ids.avicultura])).toHaveLength(0);
      expect(
        (await sql<{ imagen: null }>('SELECT imagen FROM categorias WHERE id = $1', [ids.avicultura]))[0].imagen,
      ).toBeNull();
    });

    it('en una categoría que solo tenía enlace, DELETE lo quita (origen null)', async () => {
      const r = await http
        .delete(`${API}/admin/categorias/${ids.porcicultura}/imagen`)
        .set(conToken('admin'))
        .expect(200);
      expect(r.body).toMatchObject({ slug: 'porcicultura', imagen: null, origenImagen: null });
    });

    it('volver a subir después de quitarla da una versión NUEVA (la URL vieja en caché no se reutiliza)', async () => {
      const r = await subir('avicultura', webp('otra-vez'), 'otra.webp', 'image/webp').expect(200);
      const v = versionDe(r.body.imagen, 'avicultura');
      expect(v2).toBeGreaterThan(v1);
      expect(v).toBeGreaterThan(v2);
      const servida = await foto('avicultura', { 'If-None-Match': `"v${v1}", "v${v2}"` }).expect(200);
      expect(servida.headers['etag']).toBe(`"v${v}"`);
      expect(Buffer.compare(servida.body as Buffer, webp('otra-vez'))).toBe(0);
    });
  });

  describe('límites de peticiones y documentación', () => {
    it('la foto pública queda fuera del límite general de peticiones (@SkipThrottle)', () => {
      const manejador = Object.getOwnPropertyDescriptor(CatalogoController.prototype, 'imagen')?.value as object;
      expect(Reflect.getMetadata('THROTTLER:SKIPdefault', manejador)).toBe(true);
    });

    it('Swagger documenta la subida multipart, la foto pública y el listado del admin', async () => {
      const doc = (await http.get('/api/docs-json').expect(200)).body as {
        paths: Record<string, Record<string, { requestBody?: { content: Record<string, { schema: unknown }> } }>>;
      };
      const subida = doc.paths['/api/v1/admin/categorias/{id}/imagen'];
      expect(subida.put.requestBody?.content['multipart/form-data'].schema).toMatchObject({
        type: 'object',
        required: ['archivo'],
        properties: { archivo: { type: 'string', format: 'binary' } },
      });
      expect(subida.delete).toBeDefined();
      expect(doc.paths['/api/v1/admin/categorias'].get).toBeDefined();
      expect(doc.paths['/api/v1/categorias/{slug}/imagen'].get).toBeDefined();
    });
  });
});
