/**
 * Pruebas e2e del carrusel de la portada: `GET /portada` (público: solo activas y en orden), `GET /portada/slides/:id/imagen`
 * (bytes, caché, ETag/304 y `Cross-Origin-Resource-Policy`) y la administración (`/admin/portada`: configuración,
 * diapositivas, orden, límite de 10, foto de fondo y permisos). Escriben datos, así que corren contra una BASE DESECHABLE con
 * el juego pequeño (`helpers/base-desechable.ts`: sin migraciones de demostración, pero con la 0011 y su diapositiva inicial);
 * para tener las 4 diapositivas de la demostración se aplica a mano el SQL de la `0111_portada_datos_demo`.
 *
 *   npx vitest run --config ./vitest.config.e2e.ts test/portada.e2e-spec.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { MAX_BYTES_FOTO } from '../src/common/archivos/foto.js';
import type { DatosFotos } from '../src/database/seeds/fotos-sql.js';
import { PortadaPublicoController } from '../src/modules/portada/portada-publico.controller.js';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';

const base = await crearBaseDesechable('portada');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e del carrusel de la portada.\n');
}

const RAIZ = join(import.meta.dirname, '..');
const SQL_0111 = readFileSync(join(RAIZ, 'src', 'database', 'migrations', '0111_portada_datos_demo.up.sql'), 'utf8');
const fotos = JSON.parse(
  readFileSync(join(RAIZ, 'src', 'database', 'seeds', 'data', 'fotos-demo.json'), 'utf8'),
) as DatosFotos;
const url = (fuente: string): string => fotos.fuentes[fuente].url;

const INICIAL = '749c664f-c88b-5de2-933c-218e844faebe';
const PRODUCCION = '7d0bc654-ee55-5564-9dd7-864d0549a881';
const ASISTENCIA = '408ce0b4-745b-5213-b7d5-48a2801a282c';
const TRANSPORTE = '14e5a71b-67c6-5d82-b965-5111f9d5130a';
const NO_EXISTE = '00000000-0000-4000-8000-000000000000';

// Fotos mínimas: la cabecera real de cada formato y unos bytes de relleno distintos en cada una.
const png = (relleno = 'a'): Buffer =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`IHDR-png-${relleno}`)]);
const jpeg = (relleno = 'a'): Buffer =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`JFIF-${relleno}`)]);

const ISO_CON_ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?[+-]\d{2}:\d{2}$/;
const RUTA_SUBIDA = (id: string) => new RegExp(`^/api/v1/portada/slides/${id}/imagen\\?v=(\\d+)$`);
const SIN_SUBIDA = { imagenTipo: null, imagenBytes: null, imagenActualizadaEn: null };
const CLAVES_PUBLICAS = ['descripcion', 'enlaceBoton', 'id', 'imagen', 'textoBoton', 'titulo', 'tituloDestacado'];
const CLAVES_ADMIN = [
  ...CLAVES_PUBLICAS,
  'activo',
  'actualizadoEn',
  'creadoEn',
  'imagenActualizadaEn',
  'imagenBytes',
  'imagenTipo',
  'orden',
  'origenImagen',
].toSorted();

interface SlidePublico {
  id: string;
  titulo: string;
  tituloDestacado: string | null;
  descripcion: string;
  textoBoton: string | null;
  enlaceBoton: string | null;
  imagen: string | null;
}
interface SlideAdmin extends SlidePublico {
  orden: number;
  activo: boolean;
  origenImagen: 'subida' | 'enlace' | null;
  imagenTipo: string | null;
  imagenBytes: number | null;
  imagenActualizadaEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
}
interface Portada<S> {
  intervaloSegundos: number;
  autoplay: boolean;
  slides: S[];
}

/** Las 4 diapositivas de la demostración, tal como las ve el público. */
const DEMO: SlidePublico[] = [
  {
    id: INICIAL,
    titulo: 'Todo para tu finca,',
    tituloDestacado: 'en un solo lugar',
    descripcion:
      'Insumos, asistencia técnica, experiencias y transporte del campo colombiano. Compara por costo total: precio más envío hasta tu finca.',
    textoBoton: null,
    enlaceBoton: null,
    imagen: url('f62e301cfee'),
  },
  {
    id: PRODUCCION,
    titulo: 'Impulsa tu producción',
    tituloDestacado: 'con lo mejor del campo',
    descripcion: 'Encuentra insumos, maquinaria y aliados para hacer crecer tu finca.',
    textoBoton: 'Explorar productos',
    enlaceBoton: '/buscar',
    imagen: url('f59d1261240'),
  },
  {
    id: ASISTENCIA,
    titulo: 'Asistencia técnica',
    tituloDestacado: 'para tu finca',
    descripcion: 'Veterinarios, agrónomos y zootecnistas de tu región, con su tarifa y su cobertura.',
    textoBoton: 'Ver profesionales',
    enlaceBoton: '/profesionales',
    imagen: url('fc1c04dd9a5'),
  },
  {
    id: TRANSPORTE,
    titulo: 'Transporte para tu carga',
    tituloDestacado: 'del campo a tu destino',
    descripcion: 'Fletes de ganado, cosecha y maquinaria con transportadores que cubren tu municipio.',
    textoBoton: 'Pedir un flete',
    enlaceBoton: '/transporte',
    imagen: url('f1f622478ac'),
  },
];

describe.skipIf(!base)('Carrusel de la portada (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const conToken = (quien = 'admin') => ({ Authorization: `Bearer ${tokens[quien]}` });

  const sql = async <T>(texto: string, parametros: unknown[] = []): Promise<T[]> =>
    (await base!.pool.query(texto, parametros)).rows as T[];
  const publica = async (): Promise<Portada<SlidePublico>> =>
    (await http.get(`${API}/portada`).expect(200)).body as Portada<SlidePublico>;
  const admin = async (): Promise<Portada<SlideAdmin>> =>
    (await http.get(`${API}/admin/portada`).set(conToken()).expect(200)).body as Portada<SlideAdmin>;
  const slideAdmin = async (id: string): Promise<SlideAdmin> => (await admin()).slides.find((s) => s.id === id)!;
  const crear = (cuerpo: Record<string, unknown>, quien = 'admin') =>
    http.post(`${API}/admin/portada/slides`).set(conToken(quien)).send(cuerpo);
  const editar = (id: string, cuerpo: Record<string, unknown>, quien = 'admin') =>
    http.patch(`${API}/admin/portada/slides/${id}`).set(conToken(quien)).send(cuerpo);
  const ordenar = (ids: unknown, quien = 'admin') =>
    http.put(`${API}/admin/portada/orden`).set(conToken(quien)).send({ ids });
  const subir = (id: string, cuerpo: Buffer, nombre: string, tipo: string, quien = 'admin') =>
    http
      .put(`${API}/admin/portada/slides/${id}/imagen`)
      .set(conToken(quien))
      .attach('archivo', cuerpo, { filename: nombre, contentType: tipo });
  const foto = (id: string, cabeceras: Record<string, string> = {}) =>
    http.get(`${API}/portada/slides/${id}/imagen`).set(cabeceras).responseType('blob'); // cuerpo como Buffer
  const versionDe = (ruta: string | null, id: string): number => Number(RUTA_SUBIDA(id).exec(ruta ?? '')?.[1]);
  const validacion = (detalles: Record<string, string>) => ({
    codigo: 'VALIDACION_FALLIDA',
    mensaje: 'Revisa los datos enviados.',
    detalles,
  });
  const NO_ENCONTRADA = { codigo: 'SLIDE_NO_ENCONTRADO', mensaje: 'La diapositiva no existe.' };
  const SIN_CAMBIOS = { codigo: 'SIN_CAMBIOS', mensaje: 'No hay cambios para guardar.' };

  /** Diapositivas creadas en las pruebas. */
  const creadas: Record<string, string> = {};

  beforeAll(async () => {
    // Diapositivas de demostración (la base desechable no aplica las migraciones `_datos_demo`).
    await base!.pool.query(SQL_0111);
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    tokens.admin = await iniciarSesion(app, 'admin@demo.zuagroo.test');
    tokens.vendedor = await iniciarSesion(app, 'ricardo@san-isidro.demo.zuagroo.test');
    tokens.comprador = await iniciarSesion(app, 'carlos@demo.zuagroo.test');
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  describe('estado inicial (diapositivas de demostración)', () => {
    it('GET /portada (sin sesión): configuración por defecto y las 4 diapositivas en orden, con su enlace de foto', async () => {
      const r = await http.get(`${API}/portada`).expect(200);
      expect(r.body).toEqual({ intervaloSegundos: 6, autoplay: true, slides: DEMO });
      for (const s of (r.body as Portada<SlidePublico>).slides)
        expect(Object.keys(s).toSorted(), s.id).toEqual(CLAVES_PUBLICAS);
    });

    it('GET /admin/portada: las mismas con orden 1..4, activas, origen «enlace» y fechas ISO', async () => {
      const p = await admin();
      expect(p.intervaloSegundos).toBe(6);
      expect(p.autoplay).toBe(true);
      expect(p.slides.map((s) => [s.id, s.orden])).toEqual(DEMO.map((s, i) => [s.id, i + 1]));
      for (const [i, s] of p.slides.entries()) {
        expect(Object.keys(s).toSorted()).toEqual(CLAVES_ADMIN);
        expect(s).toMatchObject({ ...DEMO[i], activo: true, origenImagen: 'enlace', ...SIN_SUBIDA });
        expect(s.creadoEn).toMatch(ISO_CON_ZONA);
        expect(s.actualizadoEn).toMatch(ISO_CON_ZONA);
      }
    });

    it('sin foto subida, GET /portada/slides/:id/imagen es 404 con el error estándar', async () => {
      expect((await http.get(`${API}/portada/slides/${INICIAL}/imagen`).expect(404)).body).toEqual({
        codigo: 'IMAGEN_NO_ENCONTRADA',
        mensaje: 'Esta diapositiva no tiene foto subida.',
      });
      expect((await http.get(`${API}/portada/slides/${NO_EXISTE}/imagen`).expect(404)).body).toEqual(NO_ENCONTRADA);
      expect((await http.get(`${API}/portada/slides/no-es-uuid/imagen`).expect(404)).body).toEqual(NO_ENCONTRADA);
    });
  });

  describe('crear y editar diapositivas', () => {
    it('POST crea al final (orden 5), activa por defecto, con los textos recortados', async () => {
      const r = await crear({
        titulo: '  Experiencias en el campo ',
        tituloDestacado: ' para toda la familia ',
        descripcion: ' Fincas que abren sus puertas. ',
        textoBoton: 'Ver experiencias',
        enlaceBoton: '/experiencias',
      }).expect(201);
      const s = r.body as SlideAdmin;
      creadas.experiencias = s.id;
      expect(s).toMatchObject({
        titulo: 'Experiencias en el campo',
        tituloDestacado: 'para toda la familia',
        descripcion: 'Fincas que abren sus puertas.',
        textoBoton: 'Ver experiencias',
        enlaceBoton: '/experiencias',
        imagen: null,
        orden: 5,
        activo: true,
        origenImagen: null,
        ...SIN_SUBIDA,
      });
      expect(Object.keys(s).toSorted()).toEqual(CLAVES_ADMIN);
      expect(s.creadoEn).toMatch(ISO_CON_ZONA);
      const pub = await publica();
      expect(pub.slides.map((x) => x.id)).toEqual([...DEMO.map((x) => x.id), s.id]);
    });

    it('POST con solo el título y `activo: false`: no sale al público, pero el admin la ve; los opcionales vacíos son null o ""', async () => {
      const r = await crear({
        titulo: 'Oculta',
        tituloDestacado: '',
        descripcion: null,
        textoBoton: '',
        enlaceBoton: null,
        activo: false,
      }).expect(201);
      creadas.oculta = r.body.id as string;
      expect(r.body).toMatchObject({
        titulo: 'Oculta',
        tituloDestacado: null,
        descripcion: '',
        textoBoton: null,
        enlaceBoton: null,
        activo: false,
        orden: 6,
      });
      expect((await publica()).slides.map((x) => x.id)).not.toContain(creadas.oculta);
      expect((await admin()).slides.map((x) => x.orden)).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it('validación del POST: título obligatorio, topes, formato del enlace y botón completo (nada se crea)', async () => {
      expect((await crear({}).expect(400)).body).toEqual(validacion({ titulo: 'Escribe el título' }));
      expect((await crear({ titulo: '   ' }).expect(400)).body).toEqual(validacion({ titulo: 'Escribe el título' }));
      expect((await crear({ titulo: 5 }).expect(400)).body).toEqual(validacion({ titulo: 'Debe ser texto' }));
      // La FORMA se revisa primero (tipos): con `activo` que no es booleano solo sale ese error.
      expect((await crear({ titulo: 'a'.repeat(81), activo: 'sí' }).expect(400)).body).toEqual(
        validacion({ activo: 'Debe ser verdadero o falso' }),
      );
      // Con la forma bien, salen todas las de las reglas a la vez.
      expect(
        (
          await crear({
            titulo: 'a'.repeat(81),
            tituloDestacado: 'b'.repeat(61),
            descripcion: 'c'.repeat(241),
            textoBoton: 'd'.repeat(31),
            enlaceBoton: `/${'e'.repeat(300)}`,
          }).expect(400)
        ).body,
      ).toEqual(
        validacion({
          titulo: 'Máximo 80 caracteres',
          tituloDestacado: 'Máximo 60 caracteres',
          descripcion: 'Máximo 240 caracteres',
          textoBoton: 'Máximo 30 caracteres',
          enlaceBoton: 'Máximo 300 caracteres',
        }),
      );
      const FORMATO =
        'Escribe una ruta de Zu Agro que empiece por / (como /buscar) o una dirección web con http:// o https://';
      for (const enlace of [
        '//evil.com',
        '/\\evil.com',
        'buscar',
        'javascript:alert(1)',
        '/con espacio',
        'ftp://x.co/a',
      ])
        expect(
          (await crear({ titulo: 'Botón', textoBoton: 'Ir', enlaceBoton: enlace }).expect(400)).body,
          enlace,
        ).toEqual(validacion({ enlaceBoton: FORMATO }));
      expect((await crear({ titulo: 'Botón', textoBoton: 'Ir' }).expect(400)).body).toEqual(
        validacion({ enlaceBoton: 'Escribe también el enlace del botón' }),
      );
      expect((await crear({ titulo: 'Botón', enlaceBoton: '/buscar', textoBoton: '  ' }).expect(400)).body).toEqual(
        validacion({ textoBoton: 'Escribe también el texto del botón' }),
      );
      expect((await admin()).slides).toHaveLength(6);
    });

    it('acepta enlaces externos http/https y rutas con consulta', async () => {
      const r = await crear({
        titulo: 'Blog',
        textoBoton: 'Leer',
        enlaceBoton: 'https://zuagro.co/blog?tema=cafe',
      }).expect(201);
      expect(r.body).toMatchObject({ enlaceBoton: 'https://zuagro.co/blog?tema=cafe', orden: 7 });
      creadas.blog = r.body.id as string;
      const otra = await editar(creadas.blog, { enlaceBoton: '/buscar?q=huevo' }).expect(200);
      expect(otra.body.enlaceBoton).toBe('/buscar?q=huevo');
    });

    it('PATCH cambia solo lo que viene; `null`/`""` vacían la descripción y quitan el destacado; el botón se quita con los dos en null', async () => {
      const antes = await slideAdmin(creadas.experiencias);
      const r = await editar(creadas.experiencias, { titulo: ' Experiencias rurales ', tituloDestacado: null }).expect(
        200,
      );
      expect(r.body).toEqual({
        ...antes,
        titulo: 'Experiencias rurales',
        tituloDestacado: null,
        actualizadoEn: r.body.actualizadoEn,
      });
      expect((await editar(creadas.experiencias, { descripcion: '' }).expect(200)).body.descripcion).toBe('');
      // Quitar solo el texto deja el enlace suelto: se valida el resultado.
      expect((await editar(creadas.experiencias, { textoBoton: null }).expect(400)).body).toEqual(
        validacion({ textoBoton: 'Escribe también el texto del botón' }),
      );
      const sinBoton = await editar(creadas.experiencias, { textoBoton: null, enlaceBoton: '' }).expect(200);
      expect(sinBoton.body).toMatchObject({ textoBoton: null, enlaceBoton: null });
      // Agregar solo el enlace a una sin botón tampoco vale.
      expect((await editar(creadas.experiencias, { enlaceBoton: '/experiencias' }).expect(400)).body).toEqual(
        validacion({ textoBoton: 'Escribe también el texto del botón' }),
      );
      expect((await editar(creadas.experiencias, { titulo: '' }).expect(400)).body).toEqual(
        validacion({ titulo: 'Escribe el título' }),
      );
      expect((await editar(creadas.experiencias, { activo: null }).expect(400)).body).toEqual(
        validacion({ activo: 'Debe ser verdadero o falso' }),
      );
    });

    it('PATCH desactiva y activa: el público deja de verla y la vuelve a ver', async () => {
      await editar(ASISTENCIA, { activo: false }).expect(200);
      expect((await publica()).slides.map((s) => s.id)).not.toContain(ASISTENCIA);
      await editar(ASISTENCIA, { activo: true }).expect(200);
      expect((await publica()).slides.map((s) => s.id)).toContain(ASISTENCIA);
    });

    it('PATCH vacío (o con campos desconocidos) → SIN_CAMBIOS; inexistente o id que no es UUID → 404', async () => {
      expect((await editar(INICIAL, {}).expect(400)).body).toEqual(SIN_CAMBIOS);
      expect((await editar(INICIAL, { orden: 3, imagen: 'https://x.co/a.jpg' }).expect(400)).body).toEqual(SIN_CAMBIOS);
      expect((await editar(NO_EXISTE, { titulo: 'X' }).expect(404)).body).toEqual(NO_ENCONTRADA);
      expect((await editar('inicial', { titulo: 'X' }).expect(404)).body).toEqual(NO_ENCONTRADA);
    });
  });

  describe('orden', () => {
    it('PUT /admin/portada/orden con todas: el admin y el público ven el orden nuevo (el público, solo activas)', async () => {
      const actuales = (await admin()).slides.map((s) => s.id);
      const nuevo = actuales.toReversed();
      const r = await ordenar(nuevo).expect(200);
      const p = r.body as Portada<SlideAdmin>;
      expect(p.slides.map((s) => s.id)).toEqual(nuevo);
      expect(p.slides.map((s) => s.orden)).toEqual(nuevo.map((_, i) => i + 1));
      expect((await publica()).slides.map((s) => s.id)).toEqual(nuevo.filter((id) => id !== creadas.oculta));
      // Volver al orden de antes.
      await ordenar(actuales).expect(200);
      expect((await admin()).slides.map((s) => s.id)).toEqual(actuales);
    });

    it('la lista debe ser EXACTAMENTE el conjunto de diapositivas: faltantes, repetidas o extrañas → VALIDACION_FALLIDA', async () => {
      const actuales = (await admin()).slides.map((s) => s.id);
      expect((await ordenar(actuales.slice(1)).expect(400)).body).toEqual(
        validacion({ ids: 'Faltan diapositivas: manda el orden de todas' }),
      );
      expect((await ordenar([...actuales.slice(1), actuales[1]]).expect(400)).body).toEqual(
        validacion({ ids: 'Hay diapositivas repetidas en la lista' }),
      );
      expect((await ordenar([...actuales, NO_EXISTE]).expect(400)).body).toEqual(
        validacion({ ids: 'La lista trae diapositivas que no existen' }),
      );
      expect((await ordenar([...actuales.slice(1), 'no-es-uuid']).expect(400)).body).toEqual(
        validacion({ ids: 'Identificador no válido' }),
      );
      expect((await ordenar('todas').expect(400)).body).toEqual(validacion({ ids: 'Debe ser una lista' }));
      expect((await http.put(`${API}/admin/portada/orden`).set(conToken()).send({}).expect(400)).body).toEqual(
        validacion({ ids: 'Debe ser una lista' }),
      );
      expect((await admin()).slides.map((s) => s.id)).toEqual(actuales);
    });
  });

  describe('límite de 10 y borrado', () => {
    it('con peticiones simultáneas no se pasa de 10: las sobrantes reciben PORTADA_LLENA', async () => {
      const hay = (await admin()).slides.length;
      expect(hay).toBe(7);
      const respuestas = await Promise.all(Array.from({ length: 5 }, (_, i) => crear({ titulo: `Relleno ${i + 1}` })));
      const estados = respuestas.map((r) => r.status).toSorted((a, b) => a - b);
      expect(estados).toEqual([201, 201, 201, 409, 409]);
      for (const r of respuestas.filter((x) => x.status === 409))
        expect(r.body).toEqual({ codigo: 'PORTADA_LLENA', mensaje: 'La portada admite hasta 10 diapositivas.' });
      const p = await admin();
      expect(p.slides.map((s) => s.orden)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect((await crear({ titulo: 'Una más' }).expect(409)).body.codigo).toBe('PORTADA_LLENA');
    });

    it('DELETE → 204: borra (también su foto subida) y las demás quedan 1..n sin huecos; repetirlo → 404', async () => {
      await subir(PRODUCCION, png('borrar'), 'a.png', 'image/png').expect(200);
      const antes = (await admin()).slides.map((s) => s.id);
      const r = await http.delete(`${API}/admin/portada/slides/${PRODUCCION}`).set(conToken()).expect(204);
      expect(r.text).toBe('');
      const p = await admin();
      expect(p.slides.map((s) => s.id)).toEqual(antes.filter((id) => id !== PRODUCCION));
      expect(p.slides.map((s) => s.orden)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(await sql('SELECT 1 FROM portada_slide_imagenes WHERE slide_id = $1', [PRODUCCION])).toHaveLength(0);
      expect((await http.get(`${API}/portada/slides/${PRODUCCION}/imagen`).expect(404)).body).toEqual(NO_ENCONTRADA);
      expect((await http.delete(`${API}/admin/portada/slides/${PRODUCCION}`).set(conToken()).expect(404)).body).toEqual(
        NO_ENCONTRADA,
      );
      await http.delete(`${API}/admin/portada/slides/no-es-uuid`).set(conToken()).expect(404);
      // Ya cabe otra.
      creadas.otra = (await crear({ titulo: 'Cabe otra' }).expect(201)).body.id as string;
      expect((await slideAdmin(creadas.otra)).orden).toBe(10);
    });
  });

  describe('foto de fondo', () => {
    let v1 = 0;
    let v2 = 0;

    it('PUT con un PNG: la diapositiva queda con la foto subida (tipo, peso, fecha) y la ruta con ?v=', async () => {
      const archivo = png('primera');
      const r = await subir(INICIAL, archivo, 'finca.png', 'image/png').expect(200);
      const s = r.body as SlideAdmin;
      expect(s).toMatchObject({
        id: INICIAL,
        origenImagen: 'subida',
        imagenTipo: 'image/png',
        imagenBytes: archivo.length,
      });
      expect(s.imagenActualizadaEn).toMatch(ISO_CON_ZONA);
      v1 = versionDe(s.imagen, INICIAL);
      expect(v1).toBeGreaterThanOrEqual(1);
      expect(s.imagen).toBe(`/api/v1/portada/slides/${INICIAL}/imagen?v=${v1}`);
      expect((await publica()).slides.find((x) => x.id === INICIAL)?.imagen).toBe(s.imagen);
      expect(await slideAdmin(INICIAL)).toEqual(s);
      const [fila] = await sql<{ datos: Buffer; email: string }>(
        `SELECT i.datos, u.email FROM portada_slide_imagenes i JOIN usuarios u ON u.id = i.actualizado_por WHERE i.slide_id = $1`,
        [INICIAL],
      );
      expect(fila.datos.equals(archivo)).toBe(true);
      expect(fila.email).toBe('admin@demo.zuagroo.test');
      // El enlace de demostración sigue guardado de respaldo.
      expect(
        (await sql<{ imagen: string }>('SELECT imagen FROM portada_slides WHERE id = $1', [INICIAL]))[0].imagen,
      ).toBe(url('f62e301cfee'));
    });

    it('GET de la foto: bytes, Content-Type, caché de un año, ETag y Cross-Origin-Resource-Policy: cross-origin', async () => {
      const r = await foto(INICIAL).expect(200);
      expect(Buffer.compare(r.body as Buffer, png('primera'))).toBe(0);
      expect(r.headers['content-type']).toBe('image/png');
      expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(r.headers['etag']).toBe(`"v${v1}"`);
      expect(r.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      await foto(INICIAL).query({ v: v1 }).expect(200);
      // La portada en JSON sigue con el same-origin de helmet.
      expect((await http.get(`${API}/portada`).expect(200)).headers['cross-origin-resource-policy']).toBe(
        'same-origin',
      );
    });

    it('If-None-Match con la versión actual → 304 sin cuerpo; con otra → 200', async () => {
      const r = await foto(INICIAL, { 'If-None-Match': `"v${v1}"` }).expect(304);
      expect((r.body as Buffer).length).toBe(0);
      expect(r.headers['etag']).toBe(`"v${v1}"`);
      expect(r.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      await foto(INICIAL, { 'If-None-Match': `W/"v${v1}", "v999999"` }).expect(304);
      await foto(INICIAL, { 'If-None-Match': '*' }).expect(304);
      await foto(INICIAL, { 'If-None-Match': `"v${v1 + 1000}"` }).expect(200);
    });

    it('reemplazar con un JPEG declarado como application/octet-stream: se guarda como image/jpeg y la versión cambia', async () => {
      const archivo = jpeg('segunda');
      const r = await subir(INICIAL, archivo, 'foto.bin', 'application/octet-stream').expect(200);
      expect(r.body).toMatchObject({ origenImagen: 'subida', imagenTipo: 'image/jpeg', imagenBytes: archivo.length });
      v2 = versionDe(r.body.imagen, INICIAL);
      expect(v2).toBeGreaterThan(v1);
      const nueva = await foto(INICIAL, { 'If-None-Match': `"v${v1}"` }).expect(200);
      expect(nueva.headers['content-type']).toBe('image/jpeg');
      expect(nueva.headers['etag']).toBe(`"v${v2}"`);
      expect(Buffer.compare(nueva.body as Buffer, archivo)).toBe(0);
    });

    it('la foto de una diapositiva INACTIVA también se sirve (el admin la previsualiza)', async () => {
      const r = await subir(creadas.oculta, png('oculta'), 'oculta.png', 'image/png').expect(200);
      expect(r.body.activo).toBe(false);
      const servida = await foto(creadas.oculta).expect(200);
      expect(Buffer.compare(servida.body as Buffer, png('oculta'))).toBe(0);
    });

    it('acepta una foto de exactamente 2 MB', async () => {
      const cabecera = png('dos-megas');
      const archivo = Buffer.concat([cabecera, Buffer.alloc(MAX_BYTES_FOTO - cabecera.length)]);
      const r = await subir(ASISTENCIA, archivo, 'vacas.png', 'image/png').expect(200);
      expect(r.body).toMatchObject({ imagenTipo: 'image/png', imagenBytes: MAX_BYTES_FOTO });
    });

    it('rechazos con los mensajes de las fotos (nada cambia)', async () => {
      const antes = await slideAdmin(INICIAL);
      const error = (mensaje: string) => ({
        codigo: 'VALIDACION_FALLIDA',
        mensaje: 'Revisa la foto.',
        detalles: { archivo: mensaje },
      });
      expect(
        (await subir(INICIAL, Buffer.from('no es una foto\n'), 'foto.jpg', 'image/jpeg').expect(400)).body,
      ).toEqual(error('Sube una foto JPG, PNG o WebP'));
      const grande = Buffer.concat([png('grande'), Buffer.alloc(MAX_BYTES_FOTO)]);
      expect((await subir(INICIAL, grande, 'grande.png', 'image/png').expect(400)).body).toEqual(
        error('La foto pesa más de 2 MB'),
      );
      expect(
        (await http.put(`${API}/admin/portada/slides/${INICIAL}/imagen`).set(conToken()).expect(400)).body,
      ).toEqual(error('Falta la foto'));
      const dos = await http
        .put(`${API}/admin/portada/slides/${INICIAL}/imagen`)
        .set(conToken())
        .attach('archivo', png('uno'), { filename: 'a.png', contentType: 'image/png' })
        .attach('archivo', png('dos'), { filename: 'b.png', contentType: 'image/png' })
        .expect(400);
      expect(dos.body).toEqual(error('Sube una sola foto, en el campo archivo'));
      expect(await slideAdmin(INICIAL)).toEqual(antes);
      for (const id of [NO_EXISTE, 'inicial']) {
        expect((await subir(id, png(), 'a.png', 'image/png').expect(404)).body).toEqual(NO_ENCONTRADA);
        expect(
          (await http.delete(`${API}/admin/portada/slides/${id}/imagen`).set(conToken()).expect(404)).body,
        ).toEqual(NO_ENCONTRADA);
      }
    });

    it('DELETE de la foto quita la subida Y el enlace; es idempotente; volver a subir da una versión NUEVA', async () => {
      const ruta = `${API}/admin/portada/slides/${INICIAL}/imagen`;
      const r = await http.delete(ruta).set(conToken()).expect(200);
      expect(r.body).toMatchObject({ id: INICIAL, imagen: null, origenImagen: null, ...SIN_SUBIDA });
      const otra = await http.delete(ruta).set(conToken()).expect(200);
      expect({ ...otra.body, actualizadoEn: null }).toEqual({ ...r.body, actualizadoEn: null });
      expect((await publica()).slides.find((s) => s.id === INICIAL)?.imagen).toBeNull();
      expect((await http.get(`${API}/portada/slides/${INICIAL}/imagen`).expect(404)).body.codigo).toBe(
        'IMAGEN_NO_ENCONTRADA',
      );
      expect(await sql('SELECT 1 FROM portada_slide_imagenes WHERE slide_id = $1', [INICIAL])).toHaveLength(0);

      const nueva = await subir(INICIAL, png('otra-vez'), 'otra.png', 'image/png').expect(200);
      const v = versionDe(nueva.body.imagen, INICIAL);
      expect(v).toBeGreaterThan(v2);
      const servida = await foto(INICIAL, { 'If-None-Match': `"v${v1}", "v${v2}"` }).expect(200);
      expect(servida.headers['etag']).toBe(`"v${v}"`);
    });

    it('una diapositiva que solo tenía enlace queda sin foto al quitarla', async () => {
      const r = await http.delete(`${API}/admin/portada/slides/${TRANSPORTE}/imagen`).set(conToken()).expect(200);
      expect(r.body).toMatchObject({ id: TRANSPORTE, imagen: null, origenImagen: null });
    });
  });

  describe('configuración', () => {
    it('PATCH /admin/portada/config cambia el intervalo y/o el avance automático; el público lo ve', async () => {
      const r = await http
        .patch(`${API}/admin/portada/config`)
        .set(conToken())
        .send({ intervaloSegundos: 10 })
        .expect(200);
      expect(r.body).toMatchObject({ intervaloSegundos: 10, autoplay: true });
      expect((r.body as Portada<SlideAdmin>).slides).toHaveLength(10);
      const r2 = await http.patch(`${API}/admin/portada/config`).set(conToken()).send({ autoplay: false }).expect(200);
      expect(r2.body).toMatchObject({ intervaloSegundos: 10, autoplay: false });
      await http
        .patch(`${API}/admin/portada/config`)
        .set(conToken())
        .send({ intervaloSegundos: 3, autoplay: true })
        .expect(200);
      await http.patch(`${API}/admin/portada/config`).set(conToken()).send({ intervaloSegundos: 30 }).expect(200);
      const pub = await publica();
      expect([pub.intervaloSegundos, pub.autoplay]).toEqual([30, true]);
    });

    it('validación: intervalo entero de 3 a 30, autoplay booleano, al menos uno (SIN_CAMBIOS)', async () => {
      const patch = (cuerpo: unknown) =>
        http
          .patch(`${API}/admin/portada/config`)
          .set(conToken())
          .send(cuerpo as object);
      for (const malo of [2, 31, 5.5, '10', null, -1])
        expect((await patch({ intervaloSegundos: malo }).expect(400)).body, String(malo)).toEqual(
          validacion({ intervaloSegundos: 'El intervalo va de 3 a 30 segundos' }),
        );
      for (const malo of ['no', null, 0])
        expect((await patch({ autoplay: malo }).expect(400)).body, String(malo)).toEqual(
          validacion({ autoplay: 'Debe ser verdadero o falso' }),
        );
      expect((await patch({}).expect(400)).body).toEqual(SIN_CAMBIOS);
      expect((await patch({ velocidad: 5 }).expect(400)).body).toEqual(SIN_CAMBIOS);
      const pub = await publica();
      expect([pub.intervaloSegundos, pub.autoplay]).toEqual([30, true]);
    });
  });

  describe('permisos, límites de peticiones y documentación', () => {
    it('sin sesión → 401; comprador o vendedor → 403 en todas las rutas del admin', async () => {
      const rutas: [string, string, Record<string, unknown>?][] = [
        ['get', `${API}/admin/portada`],
        ['patch', `${API}/admin/portada/config`, { autoplay: false }],
        ['put', `${API}/admin/portada/orden`, { ids: [] }],
        ['post', `${API}/admin/portada/slides`, { titulo: 'Intruso' }],
        ['patch', `${API}/admin/portada/slides/${INICIAL}`, { titulo: 'Intruso' }],
        ['delete', `${API}/admin/portada/slides/${INICIAL}`],
        ['put', `${API}/admin/portada/slides/${INICIAL}/imagen`],
        ['delete', `${API}/admin/portada/slides/${INICIAL}/imagen`],
      ];
      const llamar = (metodo: string, ruta: string) =>
        (http as unknown as Record<string, (r: string) => request.Test>)[metodo](ruta);
      const enviar = (prueba: request.Test, cuerpo?: Record<string, unknown>) =>
        cuerpo ? prueba.send(cuerpo) : prueba;
      for (const [metodo, ruta, cuerpo] of rutas) {
        expect((await enviar(llamar(metodo, ruta), cuerpo).expect(401)).body.codigo, `${metodo} ${ruta}`).toBe(
          'NO_AUTENTICADO',
        );
        for (const quien of ['comprador', 'vendedor'])
          expect(
            (await enviar(llamar(metodo, ruta).set(conToken(quien)), cuerpo).expect(403)).body.codigo,
            `${quien} ${metodo} ${ruta}`,
          ).toBe('SIN_PERMISO');
      }
      expect((await slideAdmin(INICIAL)).titulo).toBe('Todo para tu finca,');
    });

    it('la foto pública queda fuera del límite general de peticiones (@SkipThrottle)', () => {
      const manejador = Object.getOwnPropertyDescriptor(PortadaPublicoController.prototype, 'imagen')?.value as object;
      expect(Reflect.getMetadata('THROTTLER:SKIPdefault', manejador)).toBe(true);
    });

    it('Swagger documenta las rutas públicas y del admin, con la subida multipart', async () => {
      const doc = (await http.get('/api/docs-json').expect(200)).body as {
        paths: Record<string, Record<string, { requestBody?: { content: Record<string, { schema: unknown }> } }>>;
      };
      expect(doc.paths[`${API}/portada`].get).toBeDefined();
      expect(doc.paths[`${API}/portada/slides/{id}/imagen`].get).toBeDefined();
      expect(doc.paths[`${API}/admin/portada`].get).toBeDefined();
      expect(doc.paths[`${API}/admin/portada/config`].patch).toBeDefined();
      expect(doc.paths[`${API}/admin/portada/orden`].put).toBeDefined();
      expect(doc.paths[`${API}/admin/portada/slides`].post).toBeDefined();
      expect(doc.paths[`${API}/admin/portada/slides/{id}`].patch).toBeDefined();
      expect(doc.paths[`${API}/admin/portada/slides/{id}`].delete).toBeDefined();
      const subida = doc.paths[`${API}/admin/portada/slides/{id}/imagen`];
      expect(subida.put.requestBody?.content['multipart/form-data'].schema).toMatchObject({
        type: 'object',
        required: ['archivo'],
        properties: { archivo: { type: 'string', format: 'binary' } },
      });
      expect(subida.delete).toBeDefined();
    });
  });
});
