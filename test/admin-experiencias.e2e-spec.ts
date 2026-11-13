/**
 * Pruebas e2e de la administración de Experiencias: `/admin/experiencias/*` (M1–M10), el contador «por aprobar» del
 * resumen (E3) y los efectos de `PATCH /admin/usuarios/:id` sobre el establecimiento (E2). Corren en una BASE DESECHABLE
 * propia, por eso pueden agregar usuarios sin afectar los conteos fijos de `admin.e2e-spec.ts`. Contrato:
 * docs/contrato-experiencias.md.
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';
import {
  consultar,
  crearEstablecimiento,
  crearExperiencia,
  crearSolicitud,
  crearUsuario,
  cuerpoEstablecimiento,
  cuerpoExperiencia,
  idDeMunicipio,
} from './helpers/experiencias.js';

const base = await crearBaseDesechable('adminexp');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn(
    '\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de administración de experiencias.\n',
  );
}

const CLAVES_ADMIN = [
  'id',
  'slug',
  'nombre',
  'tipo',
  'resumen',
  'imagen',
  'municipioId',
  'municipio',
  'departamentoId',
  'departamento',
  'categorias',
  'precioDesde',
  'unidadPrecioDesde',
  'numExperiencias',
  'conPromocion',
  'plan',
  'destacado',
  'verificado',
  'estado',
  'motivoSuspension',
  'propietario',
  'solicitudesNuevas',
  'creadoEn',
];
const CLAVES_GESTION = [
  'id',
  'slug',
  'nombre',
  'tipo',
  'resumen',
  'imagen',
  'municipioId',
  'municipio',
  'departamentoId',
  'departamento',
  'categorias',
  'precioDesde',
  'unidadPrecioDesde',
  'numExperiencias',
  'conPromocion',
  'plan',
  'destacado',
  'verificado',
  'descripcion',
  'direccion',
  'lat',
  'lng',
  'telefono',
  'whatsapp',
  'sitioWeb',
  'instagram',
  'horarioAtencion',
  'servicios',
  'galeria',
  'condiciones',
  'bioseguridad',
  'aliado',
  'verificadoEn',
  'creadoEn',
  'estado',
  'motivoSuspension',
  'emailContacto',
  'propietario',
  'completitud',
  'experiencias',
];

interface FilaAdmin {
  id: string;
  slug: string;
  nombre: string;
  estado: string;
  plan: string;
  verificado: boolean;
  destacado: boolean;
  propietario: { id: string; nombre: string; email: string } | null;
  solicitudesNuevas: number;
  motivoSuspension: string | null;
}
interface Gestion extends FilaAdmin {
  aliado: { slug: string } | null;
  verificadoEn: string | null;
  completitud: { completo: boolean; faltantes: string[] };
  experiencias: { id: string; titulo: string; activa: boolean; destacada: boolean; orden: number }[];
  municipioId: string;
  tipo: string;
}
interface Pagina<T> {
  data: T[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}

describe.skipIf(!base)('Administración de Experiencias (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const est: Record<string, string> = {};
  const exp: Record<string, string> = {};
  const sol: Record<string, string> = {};
  const mun: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const sql = <T = Record<string, unknown>>(texto: string, parametros: unknown[] = []) =>
    consultar<T>(base!.pool, texto, parametros);
  const cuenta = async (texto: string, parametros: unknown[] = []): Promise<number> =>
    Number((await sql<{ n: string }>(texto, parametros))[0].n);

  const lista = async (query = '') =>
    (await http.get(`${API}/admin/experiencias/establecimientos${query}`).set(conToken('admin')).expect(200))
      .body as Pagina<FilaAdmin>;
  const nombres = async (query = '') => (await lista(query)).data.map((e) => e.nombre);
  const ver = async (id: string) =>
    (await http.get(`${API}/admin/experiencias/establecimientos/${id}`).set(conToken('admin')).expect(200))
      .body as Gestion;
  const controlar = (id: string, cuerpo: object, quien = 'admin') =>
    http.patch(`${API}/admin/experiencias/establecimientos/${id}`).set(conToken(quien)).send(cuerpo);
  const resumen = async () => (await http.get(`${API}/admin/resumen`).set(conToken('admin')).expect(200)).body;
  const publico = (slug: string) => http.get(`${API}/experiencias/establecimientos/${slug}`);

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    const pool = base!.pool;

    for (const m of ['Rionegro', 'Medellín', 'Bucaramanga']) mun[m] = await idDeMunicipio(pool, m);
    ids.ana = await crearUsuario(pool, { nombre: 'Ana Rivera', email: 'ana@demo.zuagroo.test', rol: 'anfitrion' });
    ids.beto = await crearUsuario(pool, {
      nombre: 'Beto Gómez',
      email: 'beto@demo.zuagroo.test',
      rol: 'anfitrion',
      municipio: 'Medellín',
    });
    ids.libre = await crearUsuario(pool, { nombre: 'Libre Dueño', email: 'libre@demo.zuagroo.test', rol: 'anfitrion' });
    ids.libre2 = await crearUsuario(pool, { nombre: 'Libre Dos', email: 'libre2@demo.zuagroo.test', rol: 'anfitrion' });
    ids.inactivo = await crearUsuario(pool, {
      nombre: 'Dueño Inactivo',
      email: 'inactivo@demo.zuagroo.test',
      rol: 'anfitrion',
      activo: false,
    });
    ids.comprador = await crearUsuario(pool, {
      nombre: 'Compra Dora',
      email: 'compradora@demo.zuagroo.test',
      rol: 'comprador',
    });
    for (const [clave, email] of [
      ['admin', 'admin@demo.zuagroo.test'],
      ['ana', 'ana@demo.zuagroo.test'],
      ['comprador', 'carlos@demo.zuagroo.test'],
      ['libre', 'libre@demo.zuagroo.test'],
    ] as const)
      tokens[clave] = await iniciarSesion(app, email);

    est.aurora = await crearEstablecimiento(pool, {
      nombre: 'Finca La Aurora',
      usuarioId: ids.ana,
      plan: 'basico',
      verificado: true,
      diasAtras: 5,
      municipio: 'Rionegro',
    });
    est.glamping = await crearEstablecimiento(pool, {
      nombre: 'Glamping Montaña',
      tipo: 'hospedaje_rural',
      plan: 'premium',
      destacado: true,
      diasAtras: 10,
      municipio: 'Bucaramanga',
      bioseguridad: '',
    });
    est.roble = await crearEstablecimiento(pool, {
      nombre: 'Posada El Roble',
      tipo: 'hospedaje_rural',
      estado: 'pendiente',
      usuarioId: ids.beto,
      diasAtras: 2,
      municipio: 'Medellín',
      bioseguridad: '',
    });
    est.incompleto = await crearEstablecimiento(pool, {
      nombre: 'Finca Incompleta',
      estado: 'pendiente',
      diasAtras: 1,
      resumen: '',
      descripcion: 'corta',
      telefono: null,
      condiciones: '',
      bioseguridad: '',
    });
    est.hacienda = await crearEstablecimiento(pool, {
      nombre: 'Hacienda Vieja',
      estado: 'suspendido',
      diasAtras: 30,
      municipio: 'Medellín',
    });
    est.huerfano = await crearEstablecimiento(pool, {
      nombre: 'Posada Sin Dueño Activo',
      estado: 'pendiente',
      usuarioId: ids.inactivo,
      diasAtras: 3,
    });

    exp.recorrido = await crearExperiencia(pool, est.aurora, {
      titulo: 'Recorrido cafetero',
      categoria: 'recorrido_finca',
      precio: 40_000,
      orden: 0,
    });
    exp.cabalgata = await crearExperiencia(pool, est.aurora, {
      titulo: 'Cabalgata',
      categoria: 'cabalgata',
      precio: 90_000,
      orden: 1,
    });
    exp.domo = await crearExperiencia(pool, est.glamping, {
      titulo: 'Noche en domo',
      categoria: 'hospedaje',
      precio: 350_000,
      unidadPrecio: 'noche',
    });
    exp.suite = await crearExperiencia(pool, est.roble, {
      titulo: 'Suite del roble',
      categoria: 'hospedaje',
      precio: 200_000,
      unidadPrecio: 'noche',
    });
    exp.hacienda = await crearExperiencia(pool, est.hacienda, {
      titulo: 'Visita a la hacienda',
      categoria: 'educativa',
    });

    sol.a1 = await crearSolicitud(pool, {
      establecimientoId: est.aurora,
      experienciaId: exp.recorrido,
      nombre: 'Laura',
      diasAtras: 1,
    });
    sol.a2 = await crearSolicitud(pool, {
      establecimientoId: est.aurora,
      nombre: 'Pedro',
      estado: 'atendida',
      diasAtras: 4,
    });
    sol.g1 = await crearSolicitud(pool, {
      establecimientoId: est.glamping,
      experienciaId: exp.domo,
      nombre: 'Sofía',
      diasAtras: 2,
    });
    sol.g2 = await crearSolicitud(pool, {
      establecimientoId: est.glamping,
      nombre: 'Julián',
      estado: 'descartada',
      diasAtras: 8,
    });
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  // ───────────────────────── acceso ─────────────────────────

  describe('acceso', () => {
    it('sin token 401; el comprador y el anfitrión reciben 403 SIN_PERMISO en todas las rutas de admin', async () => {
      const rutas: [string, string][] = [
        ['get', 'establecimientos'],
        ['get', `establecimientos/${est.aurora}`],
        ['post', 'establecimientos'],
        ['put', `establecimientos/${est.aurora}`],
        ['patch', `establecimientos/${est.aurora}`],
        ['post', `establecimientos/${est.aurora}/experiencias`],
        ['put', `experiencias/${exp.recorrido}`],
        ['delete', `experiencias/${exp.recorrido}`],
        ['get', 'solicitudes'],
        ['patch', `solicitudes/${sol.a1}`],
      ];
      for (const [metodo, ruta] of rutas) {
        const url = `${API}/admin/experiencias/${ruta}`;
        await (http as unknown as Record<string, (u: string) => request.Test>)[metodo](url).send({}).expect(401);
        for (const quien of ['comprador', 'ana']) {
          const r = await (http as unknown as Record<string, (u: string) => request.Test>)
            [metodo](url)
            .set(conToken(quien))
            .send({})
            .expect(403);
          expect(r.body.codigo, `${metodo} ${ruta}`).toBe('SIN_PERMISO');
        }
      }
    });
  });

  // ───────────────────────── M1 lista ─────────────────────────

  describe('GET /admin/experiencias/establecimientos', () => {
    it('lista todos sin importar su estado: pendientes primero, luego publicados y suspendidos (lo más reciente antes)', async () => {
      const r = await lista();
      expect(r.data.map((e) => e.nombre)).toEqual([
        'Finca Incompleta',
        'Posada El Roble',
        'Posada Sin Dueño Activo',
        'Finca La Aurora',
        'Glamping Montaña',
        'Hacienda Vieja',
      ]);
      expect(r.meta).toEqual({ page: 1, perPage: 20, total: 6, totalPages: 1 });
    });

    it('cada fila trae las claves del contrato, el dueño y las solicitudes nuevas', async () => {
      const r = await lista();
      for (const e of r.data) expect(Object.keys(e).sort()).toEqual([...CLAVES_ADMIN].sort());
      const aurora = r.data.find((e) => e.slug === 'finca-la-aurora')!;
      expect(aurora).toMatchObject({
        estado: 'publicado',
        plan: 'basico',
        verificado: true,
        solicitudesNuevas: 1,
        motivoSuspension: null,
        propietario: { id: ids.ana, nombre: 'Ana Rivera', email: 'ana@demo.zuagroo.test' },
      });
      expect(r.data.find((e) => e.slug === 'glamping-montana')).toMatchObject({
        propietario: null,
        destacado: true,
        plan: 'premium',
        solicitudesNuevas: 1,
      });
      expect(r.data.find((e) => e.slug === 'hacienda-vieja')).toMatchObject({
        estado: 'suspendido',
        motivoSuspension: 'Fotos que no corresponden al lugar',
      });
    });

    it('filtra por estado, tipo, plan, validación, destacado, departamento y sin dueño', async () => {
      expect(await nombres('?estado=pendiente')).toEqual([
        'Finca Incompleta',
        'Posada El Roble',
        'Posada Sin Dueño Activo',
      ]);
      expect(await nombres('?estado=suspendido')).toEqual(['Hacienda Vieja']);
      expect(await nombres('?tipo=hospedaje_rural')).toEqual(['Posada El Roble', 'Glamping Montaña']);
      expect(await nombres('?plan=premium')).toEqual(['Glamping Montaña']);
      expect(await nombres('?verificado=true')).toEqual(['Finca La Aurora']);
      expect((await lista('?verificado=false')).meta.total).toBe(5);
      expect(await nombres('?destacado=true')).toEqual(['Glamping Montaña']);
      expect(await nombres('?sinPropietario=true')).toEqual(['Finca Incompleta', 'Glamping Montaña', 'Hacienda Vieja']);
      const [{ departamento_id: dep }] = await sql<{ departamento_id: string }>(
        'SELECT departamento_id FROM municipios WHERE id = $1',
        [mun.Bucaramanga],
      );
      expect(await nombres(`?departamentoId=${dep}`)).toEqual(['Glamping Montaña']);
    });

    it('q busca sin tildes ni mayúsculas en nombre, municipio, departamento, dueño (nombre y correo) y teléfono', async () => {
      expect(await nombres('?q=montana')).toEqual(['Glamping Montaña']);
      expect(await nombres('?q=bucaramanga')).toEqual(['Glamping Montaña']);
      expect(await nombres('?q=GOMEZ')).toEqual(['Posada El Roble']);
      expect(await nombres('?q=ana@demo')).toEqual(['Finca La Aurora']);
      expect(await nombres('?q=607%20555')).toContain('Finca La Aurora');
      expect(await nombres('?q=%25')).toEqual([]);
    });

    it('pagina y rechaza filtros inválidos con VALIDACION_FALLIDA', async () => {
      const p = await lista('?perPage=2&page=3');
      expect(p.data.map((e) => e.nombre)).toEqual(['Glamping Montaña', 'Hacienda Vieja']);
      expect(p.meta).toEqual({ page: 3, perPage: 2, total: 6, totalPages: 3 });
      for (const q of [
        '?estado=borrador',
        '?plan=oro',
        '?tipo=hotel',
        '?departamentoId=abc',
        '?verificado=quizas',
        '?perPage=101',
      ]) {
        expect(
          (await http.get(`${API}/admin/experiencias/establecimientos${q}`).set(conToken('admin')).expect(400)).body
            .codigo,
          q,
        ).toBe('VALIDACION_FALLIDA');
      }
    });
  });

  // ───────────────────────── M2 ver ─────────────────────────

  describe('GET /admin/experiencias/establecimientos/:id', () => {
    it('trae la vista completa: dueño, completitud y todas las experiencias', async () => {
      const g = (
        await http.get(`${API}/admin/experiencias/establecimientos/${est.aurora}`).set(conToken('admin')).expect(200)
      ).body;
      expect(Object.keys(g).sort()).toEqual([...CLAVES_GESTION].sort());
      expect(g.propietario.email).toBe('ana@demo.zuagroo.test');
      expect(g.completitud).toEqual({ completo: true, faltantes: [] });
      expect(g.experiencias.map((e: { titulo: string }) => e.titulo)).toEqual(['Recorrido cafetero', 'Cabalgata']);
    });

    it('un establecimiento incompleto informa qué le falta, en el orden del contrato', async () => {
      expect((await ver(est.incompleto)).completitud).toEqual({
        completo: false,
        faltantes: ['resumen', 'descripcion', 'telefono_o_whatsapp', 'condiciones', 'bioseguridad', 'experiencias'],
      });
    });

    it('un id inexistente o inválido es 404 ESTABLECIMIENTO_NO_ENCONTRADO', async () => {
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-es-uuid']) {
        const r = await http.get(`${API}/admin/experiencias/establecimientos/${id}`).set(conToken('admin')).expect(404);
        expect(r.body).toEqual({
          codigo: 'ESTABLECIMIENTO_NO_ENCONTRADO',
          mensaje: 'No encontramos ese establecimiento.',
        });
      }
    });
  });

  // ───────────────────────── M3 / M4 crear y guardar ─────────────────────────

  describe('POST y PUT /admin/experiencias/establecimientos', () => {
    let nuevo: string;

    it('M3 crea el establecimiento en revisión, sin dueño y con su slug', async () => {
      const r = await http
        .post(`${API}/admin/experiencias/establecimientos`)
        .set(conToken('admin'))
        .send(cuerpoEstablecimiento(mun.Rionegro, { nombre: 'Hacienda Nueva' }))
        .expect(201);
      expect(Object.keys(r.body).sort()).toEqual([...CLAVES_GESTION].sort());
      expect(r.body).toMatchObject({
        nombre: 'Hacienda Nueva',
        slug: 'hacienda-nueva',
        estado: 'pendiente',
        propietario: null,
        plan: 'gratis',
        verificado: false,
        destacado: false,
        whatsapp: '573001234567',
        instagram: 'finca.aurora',
        experiencias: [],
      });
      expect(r.body.completitud.faltantes).toEqual(['experiencias']);
      nuevo = r.body.id;
      await publico('hacienda-nueva').expect(404); // todavía no es público
    });

    it('dos con el mismo nombre reciben slug distinto (-2, -3…)', async () => {
      const a = await http
        .post(`${API}/admin/experiencias/establecimientos`)
        .set(conToken('admin'))
        .send(cuerpoEstablecimiento(mun.Rionegro, { nombre: 'Hacienda Nueva' }))
        .expect(201);
      const b = await http
        .post(`${API}/admin/experiencias/establecimientos`)
        .set(conToken('admin'))
        .send(cuerpoEstablecimiento(mun.Rionegro, { nombre: 'Hacienda Nueva' }))
        .expect(201);
      expect([a.body.slug, b.body.slug]).toEqual(['hacienda-nueva-2', 'hacienda-nueva-3']);
    });

    it('M3 valida y no crea nada si hay errores (incluido un municipio inexistente)', async () => {
      const antes = await cuenta('SELECT count(*) AS n FROM establecimientos');
      const r = await http
        .post(`${API}/admin/experiencias/establecimientos`)
        .set(conToken('admin'))
        .send(cuerpoEstablecimiento('00000000-0000-4000-8000-000000000000', { nombre: 'ab', telefono: 'abc' }))
        .expect(400);
      expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(r.body.detalles).sort()).toEqual(['municipioId', 'nombre', 'telefono']);
      expect(r.body.detalles.municipioId).toBe('Ese municipio no existe');
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos')).toBe(antes);
    });

    it('M4 reemplaza los campos editables y no toca estado, plan, validación, destacado, tienda ni dueño', async () => {
      const r = await http
        .put(`${API}/admin/experiencias/establecimientos/${est.aurora}`)
        .set(conToken('admin'))
        .send(
          cuerpoEstablecimiento(mun.Medellín, {
            nombre: 'Finca La Aurora Real',
            estado: 'suspendido',
            plan: 'premium',
            destacado: true,
            usuarioId: ids.beto,
          }),
        )
        .expect(200);
      expect(r.body).toMatchObject({
        nombre: 'Finca La Aurora Real',
        slug: 'finca-la-aurora',
        municipioId: mun.Medellín,
        estado: 'publicado',
        plan: 'basico',
        verificado: true,
        destacado: false,
        propietario: { id: ids.ana },
      });
    });

    it('M4 sobre un publicado que quedaría incompleto es 409 PERFIL_INCOMPLETO y no guarda nada', async () => {
      const antes = await sql('SELECT condiciones FROM establecimientos WHERE id = $1', [est.aurora]);
      const r = await http
        .put(`${API}/admin/experiencias/establecimientos/${est.aurora}`)
        .set(conToken('admin'))
        .send(cuerpoEstablecimiento(mun.Rionegro, { condiciones: '' }))
        .expect(409);
      expect(r.body.codigo).toBe('PERFIL_INCOMPLETO');
      expect(r.body.detalles).toEqual({ condiciones: expect.stringContaining('condiciones') });
      expect(await sql('SELECT condiciones FROM establecimientos WHERE id = $1', [est.aurora])).toEqual(antes);
    });

    it('M4 sobre un id inexistente es 404; sobre un pendiente se guarda incompleto', async () => {
      await http
        .put(`${API}/admin/experiencias/establecimientos/00000000-0000-4000-8000-000000000000`)
        .set(conToken('admin'))
        .send(cuerpoEstablecimiento(mun.Rionegro))
        .expect(404);
      const r = await http
        .put(`${API}/admin/experiencias/establecimientos/${nuevo}`)
        .set(conToken('admin'))
        .send(cuerpoEstablecimiento(mun.Rionegro, { condiciones: '' }))
        .expect(200);
      expect(r.body.completitud.faltantes).toEqual(['condiciones', 'experiencias']);
    });
  });

  // ───────────────────────── M5 controles ─────────────────────────

  describe('PATCH /admin/experiencias/establecimientos/:id', () => {
    it('sin ningún campo es 400 SIN_CAMBIOS (un motivo suelto no cuenta)', async () => {
      expect((await controlar(est.glamping, {}).expect(400)).body.codigo).toBe('SIN_CAMBIOS');
      expect((await controlar(est.glamping, { motivo: 'sin estado' }).expect(400)).body.codigo).toBe('SIN_CAMBIOS');
    });

    it('un id inexistente o inválido es 404 y los valores fuera del vocabulario son 400', async () => {
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-es-uuid'])
        expect((await controlar(id, { destacado: true }).expect(404)).body.codigo).toBe(
          'ESTABLECIMIENTO_NO_ENCONTRADO',
        );
      for (const cuerpo of [
        { estado: 'pendiente' },
        { estado: 'borrador' },
        { plan: 'oro' },
        { verificado: 'si' },
        { aliadoId: 'abc' },
        { usuarioId: 'abc' },
      ])
        expect((await controlar(est.glamping, cuerpo).expect(400)).body.codigo, JSON.stringify(cuerpo)).toBe(
          'VALIDACION_FALLIDA',
        );
    });

    it('publicar un perfil incompleto es 409 PERFIL_INCOMPLETO con la lista de lo que falta', async () => {
      const r = await controlar(est.incompleto, { estado: 'publicado' }).expect(409);
      expect(r.body.codigo).toBe('PERFIL_INCOMPLETO');
      expect(Object.keys(r.body.detalles)).toEqual([
        'resumen',
        'descripcion',
        'telefono_o_whatsapp',
        'condiciones',
        'bioseguridad',
        'experiencias',
      ]);
      expect((await ver(est.incompleto)).estado).toBe('pendiente');
    });

    it('todo o nada: si publicar falla, tampoco se aplican los demás controles de la misma petición', async () => {
      await controlar(est.incompleto, {
        estado: 'publicado',
        plan: 'premium',
        destacado: true,
        verificado: true,
      }).expect(409);
      expect(await ver(est.incompleto)).toMatchObject({
        estado: 'pendiente',
        plan: 'gratis',
        destacado: false,
        verificado: false,
      });
    });

    it('publica un perfil completo: aparece en el catálogo y no queda motivo', async () => {
      await publico('posada-el-roble').expect(404);
      const r = await controlar(est.roble, { estado: 'publicado' }).expect(200);
      expect(Object.keys(r.body).sort()).toEqual([...CLAVES_GESTION].sort());
      expect(r.body).toMatchObject({ estado: 'publicado', motivoSuspension: null });
      const p = await publico('posada-el-roble').expect(200);
      expect(p.body.experiencias.map((e: { titulo: string }) => e.titulo)).toEqual(['Suite del roble']);
    });

    it('suspender exige un motivo de 5 a 300 caracteres; suspendido sale del catálogo y el dueño lo ve', async () => {
      for (const motivo of [undefined, '', '  ', 'cort', 'm'.repeat(301)]) {
        const r = await controlar(est.aurora, { estado: 'suspendido', motivo }).expect(400);
        expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
        expect(r.body.detalles.motivo).toMatch(/motivo de la suspensión/);
      }
      expect((await ver(est.aurora)).estado).toBe('publicado');
      const r = await controlar(est.aurora, { estado: 'suspendido', motivo: '  Las fotos no corresponden  ' }).expect(
        200,
      );
      expect(r.body).toMatchObject({ estado: 'suspendido', motivoSuspension: 'Las fotos no corresponden' });
      await publico('finca-la-aurora').expect(404);
      expect(
        (await http.get(`${API}/experiencias/establecimientos`).expect(200)).body.data.map(
          (e: { slug: string }) => e.slug,
        ),
      ).not.toContain('finca-la-aurora');
      const resumenDueno = (await http.get(`${API}/anfitrion/resumen`).set(conToken('ana')).expect(200)).body;
      expect(resumenDueno).toMatchObject({ estado: 'suspendido', motivoSuspension: 'Las fotos no corresponden' });
    });

    it('reactivar (publicado) limpia el motivo y vuelve al catálogo', async () => {
      const r = await controlar(est.aurora, { estado: 'publicado' }).expect(200);
      expect(r.body).toMatchObject({ estado: 'publicado', motivoSuspension: null });
      await publico('finca-la-aurora').expect(200);
    });

    it('reactivar un suspendido que ya no está completo también es 409', async () => {
      await sql('UPDATE experiencias SET activa = false WHERE establecimiento_id = $1', [est.hacienda]);
      const r = await controlar(est.hacienda, { estado: 'publicado' }).expect(409);
      expect(r.body.detalles).toEqual({ experiencias: 'Publica al menos una experiencia activa' });
      await sql('UPDATE experiencias SET activa = true WHERE establecimiento_id = $1', [est.hacienda]);
      await controlar(est.hacienda, { estado: 'publicado' }).expect(200);
    });

    it('verificado fija y limpia verificadoEn; plan y destacado cambian sin más', async () => {
      const v = (await controlar(est.glamping, { verificado: true }).expect(200)).body;
      expect(v.verificado).toBe(true);
      expect(typeof v.verificadoEn).toBe('string');
      const primera = v.verificadoEn;
      expect((await controlar(est.glamping, { verificado: true }).expect(200)).body.verificadoEn).toBe(primera); // idempotente
      const q = (await controlar(est.glamping, { verificado: false, plan: 'basico', destacado: false }).expect(200))
        .body;
      expect(q).toMatchObject({ verificado: false, verificadoEn: null, plan: 'basico', destacado: false });
      await controlar(est.glamping, { plan: 'premium', destacado: true }).expect(200);
    });

    it('un plan o un destacado cambia el orden del catálogo', async () => {
      const slugs = async () =>
        ((await http.get(`${API}/experiencias/establecimientos`).expect(200)).body.data as { slug: string }[]).map(
          (e) => e.slug,
        );
      expect((await slugs())[0]).toBe('glamping-montana'); // destacado y premium
      await controlar(est.glamping, { destacado: false, plan: 'gratis' }).expect(200);
      expect((await slugs())[0]).toBe('finca-la-aurora'); // plan básico y validada
      await controlar(est.glamping, { plan: 'premium' }).expect(200);
      expect((await slugs())[0]).toBe('glamping-montana'); // el plan premium pesa más que el básico
      await controlar(est.glamping, { destacado: true }).expect(200);
    });

    it('aliadoId: solo una tienda aprobada; `null` la desvincula', async () => {
      const [{ id: aprobada }] = await sql<{ id: string }>(`SELECT id FROM aliados WHERE slug = 'san-isidro'`);
      const [{ id: pendiente }] = await sql<{ id: string }>(`SELECT id FROM aliados WHERE slug = 'campo-verde'`);
      const ok = (await controlar(est.glamping, { aliadoId: aprobada }).expect(200)).body;
      expect(ok.aliado).toMatchObject({ slug: 'san-isidro' });
      expect((await publico('glamping-montana').expect(200)).body.aliado).toMatchObject({ slug: 'san-isidro' });
      for (const aliadoId of [pendiente, '00000000-0000-4000-8000-000000000000']) {
        const r = await controlar(est.glamping, { aliadoId }).expect(404);
        expect(r.body.codigo).toBe('ALIADO_NO_ENCONTRADO');
      }
      expect((await ver(est.glamping)).aliado).toMatchObject({ slug: 'san-isidro' });
      expect((await controlar(est.glamping, { aliadoId: null }).expect(200)).body.aliado).toBeNull();
    });

    it('usuarioId: asigna un anfitrión activo y libre; `null` lo suelta', async () => {
      const r = (await controlar(est.glamping, { usuarioId: ids.libre }).expect(200)).body;
      expect(r.propietario).toEqual({ id: ids.libre, nombre: 'Libre Dueño', email: 'libre@demo.zuagroo.test' });
      // el nuevo dueño ya administra ese establecimiento
      expect((await http.get(`${API}/anfitrion/establecimiento`).set(conToken('libre')).expect(200)).body.id).toBe(
        est.glamping,
      );
      expect((await controlar(est.glamping, { usuarioId: null }).expect(200)).body.propietario).toBeNull();
      expect(
        await cuenta('SELECT count(*) AS n FROM establecimientos WHERE usuario_id IS NULL AND id = $1', [est.glamping]),
      ).toBe(1);
    });

    it('usuarioId inválido es 409 PROPIETARIO_NO_VALIDO con el motivo en detalles', async () => {
      const casos: [string, string][] = [
        [ids.inactivo, 'El usuario está desactivado'],
        [ids.comprador, 'El usuario no tiene el rol de anfitrión'],
        [ids.ana, 'Ese usuario ya administra otro establecimiento'],
        ['00000000-0000-4000-8000-000000000000', 'No encontramos a ese usuario'],
      ];
      for (const [usuarioId, motivo] of casos) {
        const r = await controlar(est.glamping, { usuarioId }).expect(409);
        expect(r.body.codigo).toBe('PROPIETARIO_NO_VALIDO');
        expect(r.body.detalles).toEqual({ usuarioId: motivo });
      }
      expect((await ver(est.glamping)).propietario).toBeNull();
    });

    it('asignar al dueño actual otra vez es válido (no cuenta como «ocupado»)', async () => {
      await controlar(est.roble, { usuarioId: ids.beto }).expect(200);
    });

    it('cambiar de dueño deja al anterior sin establecimiento propio: el servidor le crea uno vacío al entrar', async () => {
      await controlar(est.glamping, { usuarioId: ids.libre2 }).expect(200);
      await controlar(est.glamping, { usuarioId: ids.libre }).expect(200); // libre2 queda sin establecimiento
      tokens.libre2 = await iniciarSesion(app, 'libre2@demo.zuagroo.test');
      const g = (await http.get(`${API}/anfitrion/establecimiento`).set(conToken('libre2')).expect(200)).body;
      expect(g).toMatchObject({ nombre: 'Establecimiento de Libre Dos', estado: 'pendiente' });
      expect(g.id).not.toBe(est.glamping);
      await controlar(est.glamping, { usuarioId: null }).expect(200);
    });
  });

  // ───────────────────────── M6–M8 experiencias ─────────────────────────

  describe('experiencias desde el admin', () => {
    let creada: string;
    const crear = (id: string, cuerpo: object) =>
      http.post(`${API}/admin/experiencias/establecimientos/${id}/experiencias`).set(conToken('admin')).send(cuerpo);
    const guardar = (id: string, cuerpo: object) =>
      http.put(`${API}/admin/experiencias/experiencias/${id}`).set(conToken('admin')).send(cuerpo);
    const borrar = (id: string) => http.delete(`${API}/admin/experiencias/experiencias/${id}`).set(conToken('admin'));

    it('M6 crea una experiencia en cualquier establecimiento (201), con `destacada` si el admin la manda', async () => {
      const r = await crear(
        est.glamping,
        cuerpoExperiencia({ titulo: 'Fogata', categoria: 'camping', destacada: true }),
      ).expect(201);
      expect(r.body).toMatchObject({
        titulo: 'Fogata',
        establecimientoId: est.glamping,
        destacada: true,
        orden: 1,
        activa: true,
      });
      creada = r.body.id;
      const sinDestacada = await crear(est.glamping, cuerpoExperiencia({ titulo: 'Sin destacar' })).expect(400);
      expect(sinDestacada.body.detalles.destacada).toBeDefined();
    });

    it('M6 sobre un establecimiento inexistente es 404 y con datos inválidos es 400 sin crear nada', async () => {
      await crear('00000000-0000-4000-8000-000000000000', cuerpoExperiencia({ destacada: false })).expect(404);
      const antes = await cuenta('SELECT count(*) AS n FROM experiencias');
      const r = await crear(est.glamping, cuerpoExperiencia({ destacada: false, titulo: 'ab', precio: -1 })).expect(
        400,
      );
      expect(Object.keys(r.body.detalles).sort()).toEqual(['precio', 'titulo']);
      expect(await cuenta('SELECT count(*) AS n FROM experiencias')).toBe(antes);
    });

    it('M7 reemplaza todos los campos, incluida `destacada`', async () => {
      const r = await guardar(
        creada,
        cuerpoExperiencia({
          titulo: 'Fogata y estrellas',
          categoria: 'camping',
          precio: 35_000,
          destacada: false,
          activa: true,
        }),
      ).expect(200);
      expect(r.body).toMatchObject({ titulo: 'Fogata y estrellas', precio: 35_000, destacada: false });
      expect((await guardar(creada, cuerpoExperiencia({ destacada: true })).expect(200)).body.destacada).toBe(true);
    });

    it('M7 y M8 sobre una experiencia inexistente son 404 EXPERIENCIA_NO_ENCONTRADA', async () => {
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-es-uuid']) {
        expect((await guardar(id, cuerpoExperiencia({ destacada: false })).expect(404)).body.codigo).toBe(
          'EXPERIENCIA_NO_ENCONTRADA',
        );
        expect((await borrar(id).expect(404)).body.codigo).toBe('EXPERIENCIA_NO_ENCONTRADA');
      }
    });

    it('I1: el admin tampoco puede dejar sin experiencias activas a un establecimiento publicado', async () => {
      // glamping (publicado) tiene «Noche en domo» y la nueva fogata
      await guardar(creada, cuerpoExperiencia({ destacada: false, activa: false })).expect(200); // queda el domo activo
      const r1 = await guardar(exp.domo, cuerpoExperiencia({ destacada: false, activa: false })).expect(409);
      expect(r1.body).toMatchObject({
        codigo: 'PERFIL_INCOMPLETO',
        detalles: { experiencias: 'Publica al menos una experiencia activa' },
      });
      expect((await borrar(exp.domo).expect(409)).body.codigo).toBe('PERFIL_INCOMPLETO');
      expect(await cuenta('SELECT count(*) AS n FROM experiencias WHERE id = $1 AND activa', [exp.domo])).toBe(1);
    });

    it('M8 elimina (204); en un establecimiento suspendido se puede dejar sin experiencias', async () => {
      await borrar(creada).expect(204);
      expect(await cuenta('SELECT count(*) AS n FROM experiencias WHERE id = $1', [creada])).toBe(0);
      await controlar(est.glamping, { estado: 'suspendido', motivo: 'Revisión de contenido' }).expect(200);
      await borrar(exp.domo).expect(204); // suspendido: no hay invariante que cuidar
      expect((await ver(est.glamping)).completitud.faltantes).toContain('experiencias');
      await controlar(est.glamping, { estado: 'publicado' }).expect(409); // y ya no se puede volver a publicar así
    });
  });

  // ───────────────────────── M9 / M10 solicitudes ─────────────────────────

  describe('solicitudes globales', () => {
    const lista9 = async (query = '') =>
      (await http.get(`${API}/admin/experiencias/solicitudes${query}`).set(conToken('admin')).expect(200))
        .body as Pagina<Record<string, unknown>>;
    const parchar = (id: string, cuerpo: object) =>
      http.patch(`${API}/admin/experiencias/solicitudes/${id}`).set(conToken('admin')).send(cuerpo);

    it('M9 lista las de todos los establecimientos, las más nuevas primero, con el nombre del establecimiento', async () => {
      const r = await lista9();
      expect(r.data.map((s) => s.nombre)).toEqual(['Laura', 'Sofía', 'Pedro', 'Julián']);
      expect(r.data[0]).toMatchObject({
        establecimiento: 'Finca La Aurora Real',
        experiencia: 'Recorrido cafetero',
        estado: 'nueva',
      });
      expect(r.meta).toMatchObject({ page: 1, perPage: 20, total: 4 });
    });

    it('M9 filtra por estado, establecimiento y experiencia, y pagina', async () => {
      expect((await lista9('?estado=nueva')).data.map((s) => s.nombre)).toEqual(['Laura', 'Sofía']);
      expect((await lista9(`?establecimientoId=${est.glamping}`)).data.map((s) => s.nombre)).toEqual([
        'Sofía',
        'Julián',
      ]);
      expect((await lista9(`?experienciaId=${exp.recorrido}`)).data.map((s) => s.nombre)).toEqual(['Laura']);
      expect((await lista9('?perPage=3&page=2')).meta).toMatchObject({ page: 2, perPage: 3, total: 4, totalPages: 2 });
      for (const q of ['?estado=resuelta', '?establecimientoId=abc', '?experienciaId=abc'])
        expect(
          (await http.get(`${API}/admin/experiencias/solicitudes${q}`).set(conToken('admin')).expect(400)).body.codigo,
        ).toBe('VALIDACION_FALLIDA');
    });

    it('M10 cambia estado y notas de CUALQUIER establecimiento; atendidaEn se fija y se limpia', async () => {
      const a = (await parchar(sol.g1, { estado: 'atendida', notaInterna: 'Se llamó al cliente' }).expect(200)).body;
      expect(a).toMatchObject({ estado: 'atendida', notaInterna: 'Se llamó al cliente' });
      expect(typeof a.atendidaEn).toBe('string');
      expect((await parchar(sol.g1, { estado: 'nueva' }).expect(200)).body.atendidaEn).toBeNull();
    });

    it('M10: sin campos 400 SIN_CAMBIOS; nota larga o estado inválido 400; inexistente 404', async () => {
      expect((await parchar(sol.a1, {}).expect(400)).body.codigo).toBe('SIN_CAMBIOS');
      expect((await parchar(sol.a1, { notaInterna: 'n'.repeat(501) }).expect(400)).body.detalles.notaInterna).toBe(
        'Máximo 500 caracteres',
      );
      expect((await parchar(sol.a1, { estado: 'resuelta' }).expect(400)).body.codigo).toBe('VALIDACION_FALLIDA');
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-es-uuid'])
        expect((await parchar(id, { estado: 'atendida' }).expect(404)).body.codigo).toBe('SOLICITUD_NO_ENCONTRADA');
    });
  });

  // ───────────────────────── E2: cambio de rol ─────────────────────────

  describe('PATCH /admin/usuarios/:id con rol anfitrion (E2)', () => {
    const cambiar = (id: string, cuerpo: object) =>
      http.patch(`${API}/admin/usuarios/${id}`).set(conToken('admin')).send(cuerpo);

    it('al asignar el rol se crea el establecimiento vacío, en revisión y con los datos del usuario', async () => {
      const antes = await cuenta('SELECT count(*) AS n FROM establecimientos');
      const r = await cambiar(ids.comprador, { rol: 'anfitrion' }).expect(200);
      expect(r.body.roles).toEqual(['anfitrion']);
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos')).toBe(antes + 1);
      const [e] = await sql<Record<string, unknown>>('SELECT * FROM establecimientos WHERE usuario_id = $1', [
        ids.comprador,
      ]);
      expect(e).toMatchObject({
        nombre: 'Establecimiento de Compra Dora',
        slug: 'establecimiento-de-compra-dora',
        tipo: 'finca_productiva',
        estado: 'pendiente',
        telefono: '+57 300 555 0100',
        plan: 'gratis',
      });
    });

    it('repetir el cambio o activar/desactivar no crea otro establecimiento ni toca el existente', async () => {
      const antes = await cuenta('SELECT count(*) AS n FROM establecimientos');
      await cambiar(ids.comprador, { rol: 'anfitrion' }).expect(200);
      await cambiar(ids.comprador, { activo: false }).expect(200);
      await cambiar(ids.comprador, { activo: true }).expect(200);
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos')).toBe(antes);
    });

    it('quien deja de ser anfitrión conserva su establecimiento pero pierde el acceso al panel', async () => {
      tokens.compra = await iniciarSesion(app, 'compradora@demo.zuagroo.test');
      await http.get(`${API}/anfitrion/resumen`).set(conToken('compra')).expect(200);
      await cambiar(ids.comprador, { rol: 'comprador' }).expect(200);
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos WHERE usuario_id = $1', [ids.comprador])).toBe(1);
      expect((await http.get(`${API}/anfitrion/resumen`).set(conToken('compra')).expect(403)).body.codigo).toBe(
        'SIN_PERMISO',
      );
    });

    it('anfitrion no exige tienda (a diferencia de vendedor) y el administrador no puede cambiarse el rol a sí mismo', async () => {
      const [{ id: adminId }] = await sql<{ id: string }>(
        `SELECT id FROM usuarios WHERE email = 'admin@demo.zuagroo.test'`,
      );
      expect((await cambiar(adminId, { rol: 'anfitrion' }).expect(409)).body.codigo).toBe('NO_A_SI_MISMO');
      expect((await cambiar(ids.comprador, { rol: 'vendedor' }).expect(409)).body.codigo).toBe('ALIADO_REQUERIDO');
    });

    it('la lista de usuarios admite filtrar por el rol anfitrion', async () => {
      const r = (await http.get(`${API}/admin/usuarios?rol=anfitrion&perPage=100`).set(conToken('admin')).expect(200))
        .body;
      const correos = r.data.map((u: { email: string }) => u.email);
      expect(correos).toEqual(
        expect.arrayContaining(['ana@demo.zuagroo.test', 'beto@demo.zuagroo.test', 'libre@demo.zuagroo.test']),
      );
      expect(correos).not.toContain('compradora@demo.zuagroo.test');
    });
  });

  // ───────────────────────── E3: resumen ─────────────────────────

  describe('GET /admin/resumen: establecimientosPorAprobar (E3)', () => {
    it('cuenta los establecimientos pendientes sin dueño o con dueño activo', async () => {
      const antes = (await resumen()).atencion.establecimientosPorAprobar as number;
      const pendientes = await cuenta(
        `SELECT count(*) AS n FROM establecimientos e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.estado = 'pendiente' AND (e.usuario_id IS NULL OR u.activo)`,
      );
      expect(antes).toBe(pendientes);
      expect(antes).toBeGreaterThan(0);
    });

    it('baja al publicar o suspender y no cuenta los de un dueño desactivado', async () => {
      const crearPendiente = await http
        .post(`${API}/admin/experiencias/establecimientos`)
        .set(conToken('admin'))
        .send(cuerpoEstablecimiento(mun.Rionegro, { nombre: 'Para El Contador' }))
        .expect(201);
      const antes = (await resumen()).atencion.establecimientosPorAprobar as number;
      await controlar(crearPendiente.body.id, { estado: 'suspendido', motivo: 'No cumple las reglas' }).expect(200);
      expect((await resumen()).atencion.establecimientosPorAprobar).toBe(antes - 1);
      // el establecimiento del dueño inactivo (est.huerfano) no se cuenta; al reactivar al dueño sí
      const conInactivo = (await resumen()).atencion.establecimientosPorAprobar as number;
      await sql('UPDATE usuarios SET activo = true WHERE id = $1', [ids.inactivo]);
      expect((await resumen()).atencion.establecimientosPorAprobar).toBe(conInactivo + 1);
    });

    it('usuarios.porRol incluye el rol anfitrion', async () => {
      const r = await resumen();
      const fila = r.usuarios.porRol.find((x: { rol: string }) => x.rol === 'anfitrion');
      expect(fila.total).toBeGreaterThanOrEqual(5);
      expect(r.usuarios.porRol.map((x: { rol: string }) => x.rol)).toEqual([
        'comprador',
        'vendedor',
        'admin',
        'transportador',
        'profesional',
        'anfitrion',
      ]);
    });
  });
});
