/**
 * Pruebas e2e de Zu-Agroo Experiencias (agroturismo): catálogo y perfil públicos, solicitudes y eventos de visitantes sin
 * cuenta, panel del anfitrión (`/anfitrion/*`), registro con `rol: 'anfitrion'` y los límites por IP. Escriben datos, así que
 * corren contra una BASE DESECHABLE (ver `helpers/base-desechable.ts`). Contrato: docs/contrato-experiencias.md.
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { vi } from 'vitest';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';
import {
  cambiarRol,
  consultar,
  crearEstablecimiento,
  crearEvento,
  crearExperiencia,
  crearSolicitud,
  crearUsuario,
  cuerpoEstablecimiento,
  cuerpoExperiencia,
  cuerpoSolicitud,
  diaRelativo,
  idDeMunicipio,
} from './helpers/experiencias.js';

const base = await crearBaseDesechable('experiencias');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de experiencias.\n');
}

const CLAVES_RESUMEN = [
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
  'destacado',
  'verificado',
];
const CLAVES_DETALLE = [
  ...CLAVES_RESUMEN,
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
  'experiencias',
];
const CLAVES_GESTION = [...CLAVES_DETALLE, 'estado', 'motivoSuspension', 'emailContacto', 'propietario', 'completitud'];
const CLAVES_EXPERIENCIA = [
  'id',
  'establecimientoId',
  'titulo',
  'categoria',
  'resumen',
  'descripcion',
  'precio',
  'unidadPrecio',
  'duracionMinutos',
  'capacidadMaxima',
  'edadMinima',
  'dias',
  'horaInicio',
  'horaFin',
  'incluye',
  'noIncluye',
  'recomendaciones',
  'imagen',
  'galeria',
  'videoUrl',
  'promocion',
  'promocionHasta',
  'activa',
  'orden',
  'creadaEn',
  'actualizadaEn',
];
const CLAVES_SOLICITUD = [
  'id',
  'establecimientoId',
  'establecimiento',
  'experienciaId',
  'experiencia',
  'nombre',
  'telefono',
  'email',
  'fechaTentativa',
  'numPersonas',
  'mensaje',
  'estado',
  'notaInterna',
  'creadaEn',
  'atendidaEn',
];

interface Resumen {
  id: string;
  slug: string;
  nombre: string;
  categorias: string[];
  precioDesde: number | null;
  unidadPrecioDesde: string | null;
  numExperiencias: number;
  conPromocion: boolean;
  destacado: boolean;
  verificado: boolean;
}
interface Pagina<T> {
  data: T[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}
interface ExperienciaApi {
  id: string;
  titulo: string;
  categoria: string;
  precio: number | null;
  promocion: string | null;
  promocionHasta: string | null;
  activa: boolean;
  orden: number;
  dias: string[];
}
interface Gestion {
  id: string;
  slug: string;
  nombre: string;
  tipo: string;
  estado: string;
  verificado: boolean;
  destacado: boolean;
  whatsapp: string | null;
  instagram: string | null;
  telefono: string | null;
  motivoSuspension: string | null;
  emailContacto: string | null;
  propietario: { id: string; nombre: string; email: string } | null;
  completitud: { completo: boolean; faltantes: string[] };
  experiencias: ExperienciaApi[];
  municipioId: string;
}

describe.skipIf(!base)('Experiencias (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const est: Record<string, string> = {};
  const exp: Record<string, string> = {};
  const mun: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const sql = <T = Record<string, unknown>>(texto: string, parametros: unknown[] = []) =>
    consultar<T>(base!.pool, texto, parametros);
  const cuenta = async (texto: string, parametros: unknown[] = []): Promise<number> =>
    Number((await sql<{ n: string }>(texto, parametros))[0].n);

  const catalogo = async (query = '') =>
    (await http.get(`${API}/experiencias/establecimientos${query}`).expect(200)).body as Pagina<Resumen>;
  const slugs = async (query = '') => (await catalogo(query)).data.map((e) => e.slug);
  const miEst = async (quien: string) =>
    (await http.get(`${API}/anfitrion/establecimiento`).set(conToken(quien)).expect(200)).body as Gestion;

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    const pool = base!.pool;

    for (const m of ['Rionegro', 'Medellín', 'Bucaramanga', 'Santa Rosa de Osos'])
      mun[m] = await idDeMunicipio(pool, m);
    ids.ana = await crearUsuario(pool, { nombre: 'Ana Rivera', email: 'ana@demo.zuagroo.test', rol: 'anfitrion' });
    ids.beto = await crearUsuario(pool, {
      nombre: 'Beto Gómez',
      email: 'beto@demo.zuagroo.test',
      rol: 'anfitrion',
      municipio: 'Medellín',
    });
    ids.sin = await crearUsuario(pool, { nombre: 'Sin Casa', email: 'sin@demo.zuagroo.test', rol: 'anfitrion' });
    ids.temp = await crearUsuario(pool, { nombre: 'Temporal', email: 'temp@demo.zuagroo.test', rol: 'anfitrion' });
    ids.baja = await crearUsuario(pool, {
      nombre: 'De Baja',
      email: 'baja@demo.zuagroo.test',
      rol: 'anfitrion',
      activo: true,
    });
    for (const [clave, email] of [
      ['ana', 'ana@demo.zuagroo.test'],
      ['beto', 'beto@demo.zuagroo.test'],
      ['sin', 'sin@demo.zuagroo.test'],
      ['temp', 'temp@demo.zuagroo.test'],
      ['baja', 'baja@demo.zuagroo.test'],
      ['admin', 'admin@demo.zuagroo.test'],
      ['comprador', 'carlos@demo.zuagroo.test'],
    ] as const)
      tokens[clave] = await iniciarSesion(app, email);

    // Catálogo: relevancia esperada (sin membresías, prioridad 0) = validados primero y más recientes antes: aurora, glamping, fogón, mirador.
    est.aurora = await crearEstablecimiento(pool, {
      nombre: 'Finca La Aurora',
      usuarioId: ids.ana,
      verificado: true,
      diasAtras: 5,
      municipio: 'Rionegro',
      aliado: 'san-isidro',
      whatsapp: '573001234567',
    });
    est.glamping = await crearEstablecimiento(pool, {
      nombre: 'Glamping Montaña',
      tipo: 'hospedaje_rural',
      verificado: true,
      diasAtras: 10,
      municipio: 'Bucaramanga',
      bioseguridad: '',
    });
    est.fogon = await crearEstablecimiento(pool, {
      nombre: 'Restaurante El Fogón',
      tipo: 'gastronomia_cultura',
      diasAtras: 1,
      municipio: 'Medellín',
      bioseguridad: '',
    });
    est.mirador = await crearEstablecimiento(pool, {
      nombre: 'Mirador Los Pinos',
      tipo: 'recreacion_naturaleza',
      diasAtras: 20,
      municipio: 'Santa Rosa de Osos',
      aliado: 'campo-verde',
      bioseguridad: '',
    });
    est.roble = await crearEstablecimiento(pool, {
      nombre: 'Posada El Roble',
      tipo: 'hospedaje_rural',
      estado: 'pendiente',
      usuarioId: ids.beto,
      municipio: 'Medellín',
      bioseguridad: '',
    });
    est.hacienda = await crearEstablecimiento(pool, {
      nombre: 'Hacienda Vieja',
      estado: 'suspendido',
      municipio: 'Medellín',
    });

    exp.recorrido = await crearExperiencia(pool, est.aurora, {
      titulo: 'Recorrido cafetero',
      categoria: 'recorrido_finca',
      precio: 40_000,
      orden: 0,
      promocion: 'Niños gratis',
      promocionHasta: diaRelativo(10),
    });
    exp.cabalgata = await crearExperiencia(pool, est.aurora, {
      titulo: 'Cabalgata al mirador',
      categoria: 'cabalgata',
      precio: 90_000,
      orden: 1,
      promocion: '2 x 1',
      promocionHasta: diaRelativo(-3),
    });
    exp.taller = await crearExperiencia(pool, est.aurora, {
      titulo: 'Taller de barismo',
      categoria: 'taller',
      precio: 20_000,
      activa: false,
      orden: 2,
    });
    exp.almuerzo = await crearExperiencia(pool, est.aurora, {
      titulo: 'Almuerzo campesino',
      categoria: 'gastronomia',
      precio: null,
      orden: 3,
    });
    exp.domo = await crearExperiencia(pool, est.glamping, {
      titulo: 'Noche en domo',
      categoria: 'hospedaje',
      precio: 350_000,
      unidadPrecio: 'noche',
      orden: 0,
    });
    exp.fogata = await crearExperiencia(pool, est.glamping, {
      titulo: 'Fogata y estrellas',
      categoria: 'camping',
      precio: 30_000,
      orden: 1,
    });
    exp.parrilla = await crearExperiencia(pool, est.fogon, {
      titulo: 'Parrilla campesina',
      categoria: 'gastronomia',
      precio: 45_000,
      orden: 0,
    });
    exp.caminata = await crearExperiencia(pool, est.mirador, {
      titulo: 'Caminata al mirador',
      categoria: 'senderismo',
      precio: null,
      orden: 0,
    });
    exp.suite = await crearExperiencia(pool, est.roble, {
      titulo: 'Suite del roble',
      categoria: 'hospedaje',
      precio: 200_000,
      unidadPrecio: 'noche',
    });

    // Panel de Ana: eventos y solicitudes con fechas explícitas.
    for (let i = 0; i < 3; i++) await crearEvento(pool, { establecimientoId: est.aurora, tipo: 'vista', diasAtras: i });
    await crearEvento(pool, { establecimientoId: est.aurora, tipo: 'vista', diasAtras: 40 });
    await crearEvento(pool, { establecimientoId: est.aurora, tipo: 'whatsapp', diasAtras: 2 });
    await crearEvento(pool, { establecimientoId: est.aurora, tipo: 'whatsapp', diasAtras: 5 });
    await crearEvento(pool, { establecimientoId: est.aurora, tipo: 'whatsapp', diasAtras: 45 });
    await crearEvento(pool, { establecimientoId: est.aurora, tipo: 'telefono', diasAtras: 1 });
    exp.solNueva = await crearSolicitud(pool, {
      establecimientoId: est.aurora,
      experienciaId: exp.recorrido,
      nombre: 'Laura Nueva',
      diasAtras: 1,
      mensaje: 'Somos 5',
    });
    exp.solVieja = await crearSolicitud(pool, { establecimientoId: est.aurora, nombre: 'Pedro Viejo', diasAtras: 40 });
    exp.solAtendida = await crearSolicitud(pool, {
      establecimientoId: est.aurora,
      experienciaId: exp.cabalgata,
      nombre: 'Sofía Atendida',
      estado: 'atendida',
      diasAtras: 3,
    });
    exp.solDeBeto = await crearSolicitud(pool, { establecimientoId: est.roble, nombre: 'Para Beto' });
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  // ───────────────────────── catálogo público ─────────────────────────

  describe('GET /experiencias/establecimientos', () => {
    it('es público y solo lista los publicados, por relevancia (prioridad del plan, validado, reciente)', async () => {
      const r = await catalogo();
      expect(r.data.map((e) => e.slug)).toEqual([
        'finca-la-aurora',
        'glamping-montana',
        'restaurante-el-fogon',
        'mirador-los-pinos',
      ]);
      expect(r.meta).toEqual({ page: 1, perPage: 12, total: 4, totalPages: 1 });
    });

    it('cada tarjeta trae exactamente las claves del contrato y ningún dato privado', async () => {
      for (const e of (await catalogo()).data) expect(Object.keys(e).sort()).toEqual([...CLAVES_RESUMEN].sort());
    });

    it('precioDesde es el menor precio de las experiencias ACTIVAS con precio; las categorías van en orden del vocabulario', async () => {
      const r = await catalogo();
      const aurora = r.data.find((e) => e.slug === 'finca-la-aurora')!;
      expect(aurora).toMatchObject({
        precioDesde: 40_000,
        unidadPrecioDesde: 'persona',
        numExperiencias: 3,
        conPromocion: true,
        destacado: false,
        verificado: true,
      });
      expect(aurora.categorias).toEqual(['recorrido_finca', 'cabalgata', 'gastronomia']); // el taller está inactivo
      const glamping = r.data.find((e) => e.slug === 'glamping-montana')!;
      expect(glamping).toMatchObject({
        precioDesde: 30_000,
        unidadPrecioDesde: 'persona',
        destacado: false, // sin membresía no hay insignia (el destacado ya no se pone a mano)
      });
      expect(glamping.categorias).toEqual(['hospedaje', 'camping']);
      const mirador = r.data.find((e) => e.slug === 'mirador-los-pinos')!;
      expect(mirador).toMatchObject({ precioDesde: null, unidadPrecioDesde: null, conPromocion: false });
    });

    it('una promoción vencida no cuenta como promoción', async () => {
      await sql('UPDATE experiencias SET promocion_hasta = $2::date WHERE id = $1', [exp.recorrido, diaRelativo(-1)]);
      expect((await catalogo()).data.find((e) => e.slug === 'finca-la-aurora')!.conPromocion).toBe(false);
      await sql('UPDATE experiencias SET promocion_hasta = $2::date WHERE id = $1', [exp.recorrido, diaRelativo(0)]);
      expect((await catalogo()).data.find((e) => e.slug === 'finca-la-aurora')!.conPromocion).toBe(true); // hoy aún vale
      await sql('UPDATE experiencias SET promocion_hasta = $2::date WHERE id = $1', [exp.recorrido, diaRelativo(10)]);
    });

    it('orden=precio_asc deja los sin precio al final y orden=recientes va por fecha de alta', async () => {
      expect(await slugs('?orden=precio_asc')).toEqual([
        'glamping-montana',
        'finca-la-aurora',
        'restaurante-el-fogon',
        'mirador-los-pinos',
      ]);
      expect(await slugs('?orden=recientes')).toEqual([
        'restaurante-el-fogon',
        'finca-la-aurora',
        'glamping-montana',
        'mirador-los-pinos',
      ]);
      expect(await slugs('?orden=relevancia')).toEqual(await slugs());
    });

    it('filtra por tipo, categoría, municipio, departamento y destacado', async () => {
      expect(await slugs('?tipo=hospedaje_rural')).toEqual(['glamping-montana']); // la posada es pendiente
      expect(await slugs('?categoria=gastronomia')).toEqual(['finca-la-aurora', 'restaurante-el-fogon']);
      expect(await slugs('?categoria=taller')).toEqual([]); // solo existe inactiva
      expect(await slugs(`?municipioId=${mun.Bucaramanga}`)).toEqual(['glamping-montana']);
      const [{ departamento_id: departamentoId }] = await sql<{ departamento_id: string }>(
        'SELECT departamento_id FROM municipios WHERE id = $1',
        [mun.Rionegro],
      );
      expect(await slugs(`?departamentoId=${departamentoId}`)).toEqual([
        'finca-la-aurora',
        'restaurante-el-fogon',
        'mirador-los-pinos',
      ]);
      expect(await slugs('?destacado=true')).toEqual([]); // el destacado sale de la membresía del dueño (ver membresias-efectos)
      expect((await slugs('?destacado=false')).length).toBe(4);
    });

    it('q busca sin distinguir mayúsculas ni tildes en nombre, municipio y títulos de experiencias', async () => {
      expect(await slugs('?q=fogon')).toEqual(['restaurante-el-fogon']);
      expect(await slugs('?q=BUCARAMANGA')).toEqual(['glamping-montana']);
      expect(await slugs('?q=cabalgata')).toEqual(['finca-la-aurora']);
      expect(await slugs('?q=medellin')).toEqual(['restaurante-el-fogon']);
      expect(await slugs('?q=taller')).toEqual([]); // el título de una experiencia inactiva no cuenta
      expect(await slugs('?q=100%25')).toEqual([]); // el % se escapa, no es comodín
    });

    it('los parámetros vacíos se ignoran', async () => {
      expect((await slugs('?q=&tipo=&categoria=&municipioId=&departamentoId=&destacado=&orden=')).length).toBe(4);
    });

    it('pagina con page y perPage', async () => {
      const p2 = await catalogo('?perPage=2&page=2');
      expect(p2.data.map((e) => e.slug)).toEqual(['restaurante-el-fogon', 'mirador-los-pinos']);
      expect(p2.meta).toEqual({ page: 2, perPage: 2, total: 4, totalPages: 2 });
      const p3 = await catalogo('?perPage=2&page=3');
      expect(p3.data).toEqual([]);
      expect(p3.meta.total).toBe(4);
    });

    it('un valor fuera del vocabulario, un UUID inválido o un perPage > 50 es VALIDACION_FALLIDA', async () => {
      const casos: [string, string][] = [
        ['?tipo=hotel', 'tipo'],
        ['?categoria=spa', 'categoria'],
        ['?orden=barato', 'orden'],
        ['?municipioId=abc', 'municipioId'],
        ['?departamentoId=abc', 'departamentoId'],
        ['?perPage=51', 'perPage'],
        ['?page=0', 'page'],
        ['?destacado=quizas', 'destacado'],
      ];
      for (const [query, campo] of casos) {
        const r = await http.get(`${API}/experiencias/establecimientos${query}`).expect(400);
        expect(r.body.codigo, query).toBe('VALIDACION_FALLIDA');
        expect(r.body.detalles[campo], query).toBeDefined();
      }
    });
  });

  // ───────────────────────── perfil público ─────────────────────────

  describe('GET /experiencias/establecimientos/:slug', () => {
    const detalle = async (slug: string) =>
      (await http.get(`${API}/experiencias/establecimientos/${slug}`).expect(200)).body as Record<string, unknown> & {
        experiencias: ExperienciaApi[];
        aliado: Record<string, string> | null;
      };

    it('trae el perfil con las claves del contrato, sin datos privados, y solo las experiencias activas', async () => {
      const d = await detalle('finca-la-aurora');
      expect(Object.keys(d).sort()).toEqual([...CLAVES_DETALLE].sort());
      expect(d).not.toHaveProperty('emailContacto');
      expect(d).not.toHaveProperty('estado');
      expect(d).not.toHaveProperty('propietario');
      expect(d).not.toHaveProperty('usuarioId');
      expect(d).toMatchObject({
        nombre: 'Finca La Aurora',
        whatsapp: '573001234567',
        verificado: true,
        destacado: false,
      });
      expect(d.experiencias.map((e) => e.titulo)).toEqual([
        'Recorrido cafetero',
        'Cabalgata al mirador',
        'Almuerzo campesino',
      ]);
      for (const e of d.experiencias) expect(Object.keys(e).sort()).toEqual([...CLAVES_EXPERIENCIA].sort());
    });

    it('una promoción vencida llega null y la vigente llega con su fecha', async () => {
      const d = await detalle('finca-la-aurora');
      const recorrido = d.experiencias.find((e) => e.titulo === 'Recorrido cafetero')!;
      const cabalgata = d.experiencias.find((e) => e.titulo === 'Cabalgata al mirador')!;
      expect(recorrido).toMatchObject({ promocion: 'Niños gratis', promocionHasta: diaRelativo(10) });
      expect(cabalgata).toMatchObject({ promocion: null, promocionHasta: null });
    });

    it('las experiencias salen por orden y luego por título (no hay destacadas manuales)', async () => {
      await sql('UPDATE experiencias SET orden = 0 WHERE id = $1', [exp.almuerzo]);
      expect((await detalle('finca-la-aurora')).experiencias.map((e) => e.titulo)).toEqual([
        'Almuerzo campesino',
        'Recorrido cafetero',
        'Cabalgata al mirador',
      ]);
      await sql('UPDATE experiencias SET orden = 3 WHERE id = $1', [exp.almuerzo]);
    });

    it('muestra la tienda vinculada solo si está aprobada', async () => {
      expect((await detalle('finca-la-aurora')).aliado).toMatchObject({ slug: 'san-isidro' });
      expect(Object.keys((await detalle('finca-la-aurora')).aliado!).sort()).toEqual(['id', 'logo', 'nombre', 'slug']);
      expect((await detalle('mirador-los-pinos')).aliado).toBeNull(); // campo-verde está pendiente
      expect((await detalle('glamping-montana')).aliado).toBeNull();
    });

    it('un establecimiento pendiente, suspendido o inexistente es 404 ESTABLECIMIENTO_NO_ENCONTRADO', async () => {
      for (const slug of ['posada-el-roble', 'hacienda-vieja', 'no-existe']) {
        const r = await http.get(`${API}/experiencias/establecimientos/${slug}`).expect(404);
        expect(r.body).toEqual({
          codigo: 'ESTABLECIMIENTO_NO_ENCONTRADO',
          mensaje: 'No encontramos ese establecimiento.',
        });
      }
    });
  });

  // ───────────────────────── solicitudes de visitantes (sin cuenta) ─────────────────────────

  describe('POST /experiencias/establecimientos/:slug/solicitudes', () => {
    const enviar = (slug: string, cuerpo: object, quien?: string) => {
      const r = http.post(`${API}/experiencias/establecimientos/${slug}/solicitudes`);
      return (quien ? r.set(conToken(quien)) : r).send(cuerpo);
    };

    it('sin cuenta: 201 sin cuerpo y queda guardada como «nueva» con su consentimiento', async () => {
      const r = await enviar(
        'restaurante-el-fogon',
        cuerpoSolicitud({ experienciaId: exp.parrilla, fechaTentativa: diaRelativo(15), mensaje: '  Somos cuatro  ' }),
      ).expect(201);
      expect(r.text).toBe('');
      const [fila] = await sql<Record<string, unknown>>(
        `SELECT s.*, to_char(s.fecha_tentativa, 'YYYY-MM-DD') AS dia FROM experiencia_solicitudes s WHERE s.establecimiento_id = $1`,
        [est.fogon],
      );
      expect(fila).toMatchObject({
        nombre: 'Marcela Quintero',
        telefono: '300 123 4567',
        email: 'marcela@correo.co',
        num_personas: 4,
        mensaje: 'Somos cuatro',
        acepta_datos: true,
        estado: 'nueva',
        experiencia_id: exp.parrilla,
        dia: diaRelativo(15),
        atendida_en: null,
      });
    });

    it('también la acepta con sesión, sin correo ni fecha ni mensaje', async () => {
      await enviar(
        'glamping-montana',
        cuerpoSolicitud({ email: null, fechaTentativa: null, mensaje: '', numPersonas: 2 }),
        'comprador',
      ).expect(201);
      expect(
        await cuenta('SELECT count(*) AS n FROM experiencia_solicitudes WHERE establecimiento_id = $1', [est.glamping]),
      ).toBe(1);
    });

    it('sin aceptar el tratamiento de datos no se guarda nada (400 con el campo)', async () => {
      const antes = await cuenta('SELECT count(*) AS n FROM experiencia_solicitudes');
      const r = await enviar('glamping-montana', cuerpoSolicitud({ aceptaDatos: false })).expect(400);
      expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(r.body.detalles.aceptaDatos).toMatch(/autorizar/);
      expect(await cuenta('SELECT count(*) AS n FROM experiencia_solicitudes')).toBe(antes);
    });

    it('valida cada campo y responde todos los errores a la vez', async () => {
      const r = await enviar(
        'glamping-montana',
        cuerpoSolicitud({
          nombre: 'A',
          telefono: 'abc',
          email: 'x@',
          fechaTentativa: diaRelativo(-1),
          numPersonas: 0,
          mensaje: 'm'.repeat(1001),
        }),
      ).expect(400);
      expect(Object.keys(r.body.detalles).sort()).toEqual([
        'email',
        'fechaTentativa',
        'mensaje',
        'nombre',
        'numPersonas',
        'telefono',
      ]);
      const f = await enviar('glamping-montana', cuerpoSolicitud({ fechaTentativa: '2026-02-30' })).expect(400);
      expect(f.body.detalles.fechaTentativa).toBe('Usa el formato AAAA-MM-DD');
    });

    it('rechaza tipos incorrectos y campos ausentes con VALIDACION_FALLIDA', async () => {
      const r = await enviar('glamping-montana', { nombre: 5, numPersonas: 'cuatro', aceptaDatos: 'si' }).expect(400);
      expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(r.body.detalles.nombre).toBeDefined();
      expect(r.body.detalles.telefono).toBeDefined();
      expect(r.body.detalles.numPersonas).toBeDefined();
      expect(r.body.detalles.aceptaDatos).toBeDefined();
    });

    it('la experiencia debe ser activa y del mismo establecimiento', async () => {
      for (const experienciaId of [exp.domo, exp.taller, 'no-es-uuid', '00000000-0000-4000-8000-000000000000']) {
        const r = await enviar('restaurante-el-fogon', cuerpoSolicitud({ experienciaId })).expect(400);
        expect(r.body.detalles.experienciaId, experienciaId).toBe(
          'Esa experiencia no está disponible en este establecimiento',
        );
      }
    });

    it('un establecimiento no publicado o inexistente es 404', async () => {
      for (const slug of ['posada-el-roble', 'hacienda-vieja', 'no-existe']) {
        expect((await enviar(slug, cuerpoSolicitud()).expect(404)).body.codigo).toBe('ESTABLECIMIENTO_NO_ENCONTRADO');
      }
    });
  });

  describe('POST /experiencias/establecimientos/:slug/eventos', () => {
    const evento = (slug: string, cuerpo: object) =>
      http.post(`${API}/experiencias/establecimientos/${slug}/eventos`).send(cuerpo);

    it('registra vista, whatsapp y teléfono: 204 sin cuerpo', async () => {
      for (const tipo of ['vista', 'whatsapp', 'telefono']) {
        const r = await evento('glamping-montana', { tipo }).expect(204);
        expect(r.text).toBe('');
      }
      const tipos = await sql<{ tipo: string }>(
        'SELECT tipo FROM establecimiento_eventos WHERE establecimiento_id = $1 ORDER BY tipo',
        [est.glamping],
      );
      expect(tipos.map((t) => t.tipo)).toEqual(['telefono', 'vista', 'whatsapp']);
    });

    it('un tipo inválido es 400 y un establecimiento no publicado o inexistente es 404', async () => {
      expect((await evento('glamping-montana', { tipo: 'clic' }).expect(400)).body.codigo).toBe('VALIDACION_FALLIDA');
      expect((await evento('glamping-montana', {}).expect(400)).body.detalles.tipo).toBeDefined();
      for (const slug of ['posada-el-roble', 'hacienda-vieja', 'no-existe']) {
        expect((await evento(slug, { tipo: 'vista' }).expect(404)).body.codigo).toBe('ESTABLECIMIENTO_NO_ENCONTRADO');
      }
    });
  });

  // ───────────────────────── anfitrión: acceso ─────────────────────────

  describe('acceso a /anfitrion/*', () => {
    it('sin token 401; con otro rol (comprador o admin) 403 SIN_PERMISO', async () => {
      await http.get(`${API}/anfitrion/establecimiento`).expect(401);
      for (const quien of ['comprador', 'admin']) {
        const r = await http.get(`${API}/anfitrion/establecimiento`).set(conToken(quien)).expect(403);
        expect(r.body.codigo).toBe('SIN_PERMISO');
      }
    });

    it('el rol se comprueba en la base: quien lo pierde queda fuera aunque su token siga vigente', async () => {
      await http.get(`${API}/anfitrion/resumen`).set(conToken('temp')).expect(200);
      await cambiarRol(base!.pool, ids.temp, 'comprador');
      const r = await http.get(`${API}/anfitrion/resumen`).set(conToken('temp')).expect(403);
      expect(r.body).toEqual({
        codigo: 'SIN_PERMISO',
        mensaje: 'Esta sección es solo para anfitriones de experiencias.',
      });
      // con cuerpos válidos: la forma del cuerpo se valida ANTES de llegar al servicio, que es donde se mira el rol en la base
      await http
        .put(`${API}/anfitrion/establecimiento`)
        .set(conToken('temp'))
        .send(cuerpoEstablecimiento(mun.Rionegro))
        .expect(403);
      await http.post(`${API}/anfitrion/experiencias`).set(conToken('temp')).send(cuerpoExperiencia()).expect(403);
      await http.get(`${API}/anfitrion/solicitudes`).set(conToken('temp')).expect(403);
      await http.get(`${API}/anfitrion/experiencias`).set(conToken('temp')).expect(403);
    });

    it('un usuario desactivado con token vigente recibe 403 USUARIO_INACTIVO', async () => {
      await http.get(`${API}/anfitrion/resumen`).set(conToken('baja')).expect(200);
      await sql('UPDATE usuarios SET activo = false WHERE id = $1', [ids.baja]);
      const r = await http.get(`${API}/anfitrion/establecimiento`).set(conToken('baja')).expect(403);
      expect(r.body.codigo).toBe('USUARIO_INACTIVO');
    });
  });

  // ───────────────────────── anfitrión: lectura ─────────────────────────

  describe('GET /anfitrion/establecimiento, /resumen y /experiencias', () => {
    it('devuelve el establecimiento propio con todas sus experiencias, el dueño y la completitud', async () => {
      const g = await miEst('ana');
      expect(Object.keys(g).sort()).toEqual([...CLAVES_GESTION].sort());
      expect(g).toMatchObject({
        id: est.aurora,
        slug: 'finca-la-aurora',
        estado: 'publicado',
        verificado: true,
        motivoSuspension: null,
        emailContacto: null,
        propietario: { id: ids.ana, nombre: 'Ana Rivera', email: 'ana@demo.zuagroo.test' },
        completitud: { completo: true, faltantes: [] },
      });
      expect(g.experiencias.map((e) => e.titulo)).toEqual([
        'Recorrido cafetero',
        'Cabalgata al mirador',
        'Taller de barismo',
        'Almuerzo campesino',
      ]);
      expect(g.experiencias.find((e) => e.titulo === 'Taller de barismo')!.activa).toBe(false);
      // en gestión la promoción vencida llega tal cual
      expect(g.experiencias.find((e) => e.titulo === 'Cabalgata al mirador')).toMatchObject({
        promocion: '2 x 1',
        promocionHasta: diaRelativo(-3),
      });
    });

    it('cada dueño ve solo lo suyo, aunque esté pendiente', async () => {
      const g = await miEst('beto');
      expect(g).toMatchObject({ id: est.roble, estado: 'pendiente' });
      // una posada (hospedaje rural) no necesita bioseguridad: con todo lo demás y una experiencia activa está completa
      expect(g.completitud).toEqual({ completo: true, faltantes: [] });
    });

    it('GET /anfitrion/experiencias lista todas, activas o no, por orden y título', async () => {
      const r = (await http.get(`${API}/anfitrion/experiencias`).set(conToken('ana')).expect(200))
        .body as ExperienciaApi[];
      expect(r.map((e) => e.titulo)).toEqual([
        'Recorrido cafetero',
        'Cabalgata al mirador',
        'Taller de barismo',
        'Almuerzo campesino',
      ]);
      for (const e of r) expect(Object.keys(e).sort()).toEqual([...CLAVES_EXPERIENCIA].sort());
    });

    it('el resumen cuenta vistas y contactos de los últimos 30 días y las solicitudes nuevas sin importar la fecha', async () => {
      const r = (await http.get(`${API}/anfitrion/resumen`).set(conToken('ana')).expect(200)).body;
      expect(r).toEqual({
        estado: 'publicado',
        motivoSuspension: null,
        vistas30d: 3,
        whatsapp30d: 2,
        telefono30d: 1,
        solicitudes30d: 2,
        solicitudesNuevas: 2,
        experienciasActivas: 3,
        completitud: { completo: true, faltantes: [] },
      });
    });

    it('quien tiene el rol y aún no tiene establecimiento lo recibe VACÍO y en revisión (una sola vez)', async () => {
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos WHERE usuario_id = $1', [ids.sin])).toBe(0);
      const g = await miEst('sin');
      expect(g).toMatchObject({
        nombre: 'Establecimiento de Sin Casa',
        slug: 'establecimiento-de-sin-casa',
        tipo: 'finca_productiva',
        estado: 'pendiente',
        municipioId: mun.Rionegro,
        telefono: '+57 300 555 0100',
        verificado: false,
        experiencias: [],
        propietario: { id: ids.sin, nombre: 'Sin Casa', email: 'sin@demo.zuagroo.test' },
      });
      expect(g.completitud).toEqual({
        completo: false,
        faltantes: ['resumen', 'descripcion', 'condiciones', 'bioseguridad', 'experiencias'],
      });
      expect((await miEst('sin')).id).toBe(g.id);
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos WHERE usuario_id = $1', [ids.sin])).toBe(1);
      // y aún no es público
      await http.get(`${API}/experiencias/establecimientos/establecimiento-de-sin-casa`).expect(404);
    });

    it('dos peticiones simultáneas de un dueño nuevo crean un solo establecimiento', async () => {
      const nuevo = await crearUsuario(base!.pool, {
        nombre: 'Carrera Doble',
        email: 'carrera@demo.zuagroo.test',
        rol: 'anfitrion',
      });
      tokens.carrera = await iniciarSesion(app, 'carrera@demo.zuagroo.test');
      const r = await Promise.all(
        [1, 2, 3, 4].map(() => http.get(`${API}/anfitrion/establecimiento`).set(conToken('carrera'))),
      );
      expect(r.map((x) => x.status)).toEqual([200, 200, 200, 200]);
      expect(new Set(r.map((x) => x.body.id)).size).toBe(1);
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos WHERE usuario_id = $1', [nuevo])).toBe(1);
    });
  });

  // ───────────────────────── anfitrión: guardar el perfil ─────────────────────────

  describe('PUT /anfitrion/establecimiento', () => {
    const guardar = (quien: string, cuerpo: object) =>
      http.put(`${API}/anfitrion/establecimiento`).set(conToken(quien)).send(cuerpo);

    it('reemplaza los campos editables, normaliza WhatsApp e Instagram y conserva el slug aunque cambie el nombre', async () => {
      const r = await guardar(
        'ana',
        cuerpoEstablecimiento(mun.Medellín, {
          nombre: 'Hacienda La Aurora',
          instagram: '@finca.aurora',
          whatsapp: '+57 300 123 4567',
          telefono: null,
        }),
      ).expect(200);
      expect(r.body).toMatchObject({
        id: est.aurora,
        nombre: 'Hacienda La Aurora',
        slug: 'finca-la-aurora',
        municipioId: mun.Medellín,
        whatsapp: '573001234567',
        instagram: 'finca.aurora',
        telefono: null,
        emailContacto: 'aurora@correo.co',
        estado: 'publicado',
      });
      expect(r.body.completitud.completo).toBe(true);
      // el público ve el cambio de inmediato y con el mismo slug
      expect((await http.get(`${API}/experiencias/establecimientos/finca-la-aurora`).expect(200)).body.nombre).toBe(
        'Hacienda La Aurora',
      );
    });

    it('nunca cambia estado, validación, tienda ni dueño, aunque se envíen (plan y destacado ya no existen: se ignoran)', async () => {
      const r = await guardar(
        'ana',
        cuerpoEstablecimiento(mun.Rionegro, {
          estado: 'suspendido',
          plan: 'premium',
          verificado: false,
          destacado: true,
          aliadoId: null,
          usuarioId: ids.beto,
          slug: 'otro',
        }),
      ).expect(200);
      expect(r.body).toMatchObject({
        estado: 'publicado',
        verificado: true,
        destacado: false, // derivado de la membresía: enviarlo no lo cambia
        slug: 'finca-la-aurora',
        propietario: { id: ids.ana },
      });
      expect(r.body).not.toHaveProperty('plan');
      expect(r.body.aliado).toMatchObject({ slug: 'san-isidro' });
    });

    it('valida y responde todos los errores a la vez, sin guardar nada', async () => {
      const antes = await sql('SELECT nombre, resumen FROM establecimientos WHERE id = $1', [est.aurora]);
      const r = await guardar(
        'ana',
        cuerpoEstablecimiento(mun.Rionegro, {
          nombre: 'ab',
          lat: 91,
          lng: 0,
          telefono: 'abc',
          whatsapp: '6075550100',
          emailContacto: 'x@',
          sitioWeb: 'aurora.co',
          instagram: 'con espacio',
          servicios: ['a'],
          imagen: 'foto',
          galeria: ['no-url'],
          resumen: 'r'.repeat(161),
        }),
      ).expect(400);
      expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(r.body.detalles).sort()).toEqual([
        'emailContacto',
        'galeria.0',
        'imagen',
        'instagram',
        'lat',
        'nombre',
        'resumen',
        'servicios.0',
        'sitioWeb',
        'telefono',
        'whatsapp',
      ]);
      expect(await sql('SELECT nombre, resumen FROM establecimientos WHERE id = $1', [est.aurora])).toEqual(antes);
    });

    it('un tipo fuera del vocabulario se rechaza antes de llegar a las reglas de negocio', async () => {
      const r = await guardar('ana', cuerpoEstablecimiento(mun.Rionegro, { tipo: 'hotel' })).expect(400);
      expect(r.body).toMatchObject({
        codigo: 'VALIDACION_FALLIDA',
        detalles: { tipo: 'Elige un tipo de establecimiento' },
      });
    });

    it('un municipio inexistente es VALIDACION_FALLIDA; faltar campos obligatorios también', async () => {
      const r = await guardar('ana', cuerpoEstablecimiento('00000000-0000-4000-8000-000000000000')).expect(400);
      expect(r.body.detalles.municipioId).toBe('Ese municipio no existe');
      const vacio = await guardar('ana', {}).expect(400);
      expect(vacio.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(vacio.body.detalles.nombre).toBeDefined();
      expect(vacio.body.detalles.municipioId).toBeDefined();
    });

    it('I1: estando publicado, un cambio que lo deje incompleto es 409 PERFIL_INCOMPLETO y no guarda nada', async () => {
      const antes = await sql(
        'SELECT condiciones, bioseguridad, telefono, whatsapp FROM establecimientos WHERE id = $1',
        [est.aurora],
      );
      const r = await guardar(
        'ana',
        cuerpoEstablecimiento(mun.Rionegro, { condiciones: '', bioseguridad: '', telefono: null, whatsapp: null }),
      ).expect(409);
      expect(r.body.codigo).toBe('PERFIL_INCOMPLETO');
      expect(r.body.mensaje).toBe('Al perfil todavía le falta información para publicarse.');
      expect(Object.keys(r.body.detalles)).toEqual(['telefono_o_whatsapp', 'condiciones', 'bioseguridad']);
      expect(
        await sql('SELECT condiciones, bioseguridad, telefono, whatsapp FROM establecimientos WHERE id = $1', [
          est.aurora,
        ]),
      ).toEqual(antes);
    });

    it('en cambio, un establecimiento pendiente se puede guardar incompleto y la respuesta dice qué falta', async () => {
      const r = await guardar(
        'beto',
        cuerpoEstablecimiento(mun.Medellín, {
          nombre: 'Posada El Roble',
          tipo: 'finca_productiva',
          condiciones: '',
          bioseguridad: '',
        }),
      ).expect(200);
      expect(r.body.estado).toBe('pendiente');
      expect(r.body.completitud.faltantes).toEqual(['condiciones', 'bioseguridad']);
    });

    it('A2 crea el establecimiento vacío si faltaba (un dueño sin establecimiento puede guardar de entrada)', async () => {
      const nuevo = await crearUsuario(base!.pool, {
        nombre: 'Directo Guardar',
        email: 'directo@demo.zuagroo.test',
        rol: 'anfitrion',
      });
      tokens.directo = await iniciarSesion(app, 'directo@demo.zuagroo.test');
      const r = await guardar('directo', cuerpoEstablecimiento(mun.Rionegro, { nombre: 'Finca Directa' })).expect(200);
      expect(r.body).toMatchObject({ nombre: 'Finca Directa', estado: 'pendiente', propietario: { id: nuevo } });
    });
  });

  // ───────────────────────── anfitrión: experiencias ─────────────────────────

  describe('experiencias del anfitrión (A5–A8)', () => {
    const crear = (quien: string, cuerpo: object) =>
      http.post(`${API}/anfitrion/experiencias`).set(conToken(quien)).send(cuerpo);
    const guardarExp = (quien: string, id: string, cuerpo: object) =>
      http.put(`${API}/anfitrion/experiencias/${id}`).set(conToken(quien)).send(cuerpo);
    const activar = (quien: string, id: string, activa: boolean) =>
      http.patch(`${API}/anfitrion/experiencias/${id}`).set(conToken(quien)).send({ activa });
    const borrar = (quien: string, id: string) =>
      http.delete(`${API}/anfitrion/experiencias/${id}`).set(conToken(quien));
    let nueva: string;

    it('POST crea la experiencia (201) al final de la lista y la normaliza', async () => {
      const r = await crear(
        'ana',
        cuerpoExperiencia({
          titulo: '  Pesca en el estanque  ',
          categoria: 'pesca',
          dias: ['dom', 'lun', 'dom'],
          incluye: [' Caña ', 'caña'],
          precio: null,
        }),
      ).expect(201);
      expect(Object.keys(r.body).sort()).toEqual([...CLAVES_EXPERIENCIA].sort());
      expect(r.body).toMatchObject({
        titulo: 'Pesca en el estanque',
        categoria: 'pesca',
        dias: ['lun', 'dom'],
        incluye: ['Caña'],
        precio: null,
        activa: true,
        orden: 4,
        establecimientoId: est.aurora,
        horaInicio: '08:00',
        horaFin: '10:00',
      });
      nueva = r.body.id;
    });

    it('`destacada` ya no existe: si llega en el cuerpo se ignora y la respuesta no la trae', async () => {
      const r = await crear('ana', cuerpoExperiencia({ titulo: 'Intento destacar', destacada: true })).expect(201);
      expect(r.body).not.toHaveProperty('destacada');
      await borrar('ana', r.body.id).expect(204);
    });

    it('valida y responde todos los errores a la vez', async () => {
      const r = await crear(
        'ana',
        cuerpoExperiencia({
          titulo: 'ab',
          precio: -5,
          duracionMinutos: 5,
          capacidadMaxima: 0,
          edadMinima: 120,
          dias: ['xyz'],
          horaInicio: '10:00',
          horaFin: '09:00',
          incluye: ['a'],
          imagen: 'foto',
          videoUrl: 'http://youtu.be/a',
          promocion: 'p'.repeat(141),
          promocionHasta: '2026-02-30',
        }),
      ).expect(400);
      expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(r.body.detalles).sort()).toEqual([
        'capacidadMaxima',
        'dias',
        'duracionMinutos',
        'edadMinima',
        'horaFin',
        'imagen',
        'incluye.0',
        'precio',
        'promocion',
        'promocionHasta',
        'titulo',
        'videoUrl',
      ]);
    });

    it('una categoría o una unidad de precio fuera del vocabulario se rechaza antes de las reglas de negocio', async () => {
      const r = await crear('ana', cuerpoExperiencia({ categoria: 'spa', unidadPrecio: 'hora' })).expect(400);
      expect(r.body.detalles).toEqual({
        categoria: 'Elige un tipo de experiencia',
        unidadPrecio: 'Valor no permitido',
      });
    });

    it('PUT reemplaza los campos, y la fecha de la promoción solo cuenta si hay promoción', async () => {
      const r = await guardarExp(
        'ana',
        nueva,
        cuerpoExperiencia({
          titulo: 'Pesca recreativa',
          categoria: 'pesca',
          precio: 25_000,
          promocion: null,
          promocionHasta: '2026-12-31',
          activa: false,
        }),
      ).expect(200);
      expect(r.body).toMatchObject({
        id: nueva,
        titulo: 'Pesca recreativa',
        precio: 25_000,
        promocion: null,
        promocionHasta: null,
        activa: false,
        orden: 4,
      });
    });

    it('PATCH muestra u oculta la experiencia', async () => {
      expect((await activar('ana', nueva, true).expect(200)).body.activa).toBe(true);
      expect((await activar('ana', nueva, false).expect(200)).body.activa).toBe(false);
      expect((await activar('ana', nueva, 'no' as never).expect(400)).body.codigo).toBe('VALIDACION_FALLIDA');
    });

    it('una experiencia ajena, inexistente o con id inválido es 404 EXPERIENCIA_NO_ENCONTRADA (nunca 403)', async () => {
      for (const id of [exp.suite, exp.domo, '00000000-0000-4000-8000-000000000000', 'no-es-uuid']) {
        for (const r of [
          await guardarExp('ana', id, cuerpoExperiencia()),
          await activar('ana', id, false),
          await borrar('ana', id),
        ]) {
          expect(r.status, id).toBe(404);
          expect(r.body, id).toEqual({
            codigo: 'EXPERIENCIA_NO_ENCONTRADA',
            mensaje: 'No encontramos esa experiencia.',
          });
        }
      }
      expect(await cuenta('SELECT count(*) AS n FROM experiencias WHERE id = $1 AND activa', [exp.suite])).toBe(1);
    });

    it('I1: no se puede ocultar ni eliminar la última experiencia activa de un establecimiento publicado', async () => {
      // glamping no tiene dueño: se prueba con un dueño dedicado
      const dueno = await crearUsuario(base!.pool, {
        nombre: 'Dueño Único',
        email: 'unico@demo.zuagroo.test',
        rol: 'anfitrion',
      });
      tokens.unico = await iniciarSesion(app, 'unico@demo.zuagroo.test');
      const e = await crearEstablecimiento(base!.pool, {
        nombre: 'Finca Única',
        usuarioId: dueno,
        municipio: 'Rionegro',
      });
      const x = await crearExperiencia(base!.pool, e, { titulo: 'Única experiencia' });
      for (const r of [
        await activar('unico', x, false),
        await borrar('unico', x),
        await guardarExp('unico', x, cuerpoExperiencia({ activa: false })),
      ]) {
        expect(r.status).toBe(409);
        expect(r.body.codigo).toBe('PERFIL_INCOMPLETO');
        expect(r.body.detalles).toEqual({ experiencias: 'Publica al menos una experiencia activa' });
      }
      expect(await cuenta('SELECT count(*) AS n FROM experiencias WHERE id = $1 AND activa', [x])).toBe(1);
      // con una segunda activa sí se puede
      const y = (await crear('unico', cuerpoExperiencia({ titulo: 'Segunda' })).expect(201)).body.id as string;
      await activar('unico', x, false).expect(200);
      await borrar('unico', y).expect(409); // ahora y es la última
      await activar('unico', x, true).expect(200);
      await borrar('unico', y).expect(204);
    });

    it('DELETE elimina (204) y la solicitud que la mencionaba conserva su texto con experienciaId null', async () => {
      const sol = await crearSolicitud(base!.pool, {
        establecimientoId: est.aurora,
        experienciaId: nueva,
        nombre: 'Conserva texto',
        mensaje: 'Quiero pescar',
      });
      await borrar('ana', nueva).expect(204);
      expect(await cuenta('SELECT count(*) AS n FROM experiencias WHERE id = $1', [nueva])).toBe(0);
      expect(await sql('SELECT experiencia_id, mensaje FROM experiencia_solicitudes WHERE id = $1', [sol])).toEqual([
        { experiencia_id: null, mensaje: 'Quiero pescar' },
      ]);
      await borrar('ana', nueva).expect(404);
    });

    it('un establecimiento pendiente no tiene restricción: puede quedarse sin experiencias activas', async () => {
      await activar('beto', exp.suite, false).expect(200);
      await activar('beto', exp.suite, true).expect(200);
    });
  });

  // ───────────────────────── anfitrión: solicitudes ─────────────────────────

  describe('solicitudes del anfitrión (A9, A10)', () => {
    const lista = async (quien: string, query = '') =>
      (await http.get(`${API}/anfitrion/solicitudes${query}`).set(conToken(quien)).expect(200)).body as Pagina<
        Record<string, unknown>
      >;
    const parchar = (quien: string, id: string, cuerpo: object) =>
      http.patch(`${API}/anfitrion/solicitudes/${id}`).set(conToken(quien)).send(cuerpo);

    it('lista solo las propias, las más nuevas primero, con el establecimiento y la experiencia resueltos', async () => {
      const r = await lista('ana');
      const nombres = r.data.map((s) => s.nombre);
      expect(nombres.slice(0, 3)).toEqual(['Conserva texto', 'Laura Nueva', 'Sofía Atendida']);
      expect(nombres).not.toContain('Para Beto');
      for (const s of r.data) expect(Object.keys(s).sort()).toEqual([...CLAVES_SOLICITUD].sort());
      expect(r.data.find((s) => s.nombre === 'Laura Nueva')).toMatchObject({
        establecimiento: 'Finca cafetera La Aurora',
        experienciaId: exp.recorrido,
        experiencia: 'Recorrido cafetero',
        estado: 'nueva',
        atendidaEn: null,
      });
      expect(r.data.find((s) => s.nombre === 'Conserva texto')).toMatchObject({
        experienciaId: null,
        experiencia: null,
      });
      expect(r.meta).toMatchObject({ page: 1, perPage: 20 });
    });

    it('filtra por estado y por experiencia, y pagina', async () => {
      expect((await lista('ana', '?estado=atendida')).data.map((s) => s.nombre)).toEqual(['Sofía Atendida']);
      expect((await lista('ana', `?experienciaId=${exp.recorrido}`)).data.map((s) => s.nombre)).toEqual([
        'Laura Nueva',
      ]);
      const p = await lista('ana', '?perPage=2&page=2');
      expect(p.meta).toMatchObject({ page: 2, perPage: 2, totalPages: 2 });
      expect(
        (await http.get(`${API}/anfitrion/solicitudes?estado=otra`).set(conToken('ana')).expect(400)).body.codigo,
      ).toBe('VALIDACION_FALLIDA');
    });

    it('PATCH a atendida fija atendidaEn; volver a nueva lo limpia; la nota se recorta y se guarda', async () => {
      const a = (
        await parchar('ana', exp.solNueva, { estado: 'atendida', notaInterna: '  Llamé y confirmé  ' }).expect(200)
      ).body;
      expect(a).toMatchObject({ estado: 'atendida', notaInterna: 'Llamé y confirmé' });
      expect(typeof a.atendidaEn).toBe('string');
      const primera = a.atendidaEn;
      const d = (await parchar('ana', exp.solNueva, { estado: 'descartada' }).expect(200)).body;
      expect(d.estado).toBe('descartada');
      expect(d.atendidaEn).toBe(primera); // no se pisa
      const n = (await parchar('ana', exp.solNueva, { estado: 'nueva' }).expect(200)).body;
      expect(n).toMatchObject({ estado: 'nueva', atendidaEn: null, notaInterna: 'Llamé y confirmé' });
      const solo = (await parchar('ana', exp.solNueva, { notaInterna: '' }).expect(200)).body;
      expect(solo).toMatchObject({ estado: 'nueva', notaInterna: '' });
    });

    it('sin campos es 400 SIN_CAMBIOS; una nota de más de 500 caracteres o un estado inválido es VALIDACION_FALLIDA', async () => {
      expect((await parchar('ana', exp.solNueva, {}).expect(400)).body.codigo).toBe('SIN_CAMBIOS');
      const larga = await parchar('ana', exp.solNueva, { notaInterna: 'n'.repeat(501) }).expect(400);
      expect(larga.body).toMatchObject({
        codigo: 'VALIDACION_FALLIDA',
        detalles: { notaInterna: 'Máximo 500 caracteres' },
      });
      expect((await parchar('ana', exp.solNueva, { estado: 'resuelta' }).expect(400)).body.codigo).toBe(
        'VALIDACION_FALLIDA',
      );
    });

    it('una solicitud de otro establecimiento, inexistente o con id inválido es 404 SOLICITUD_NO_ENCONTRADA', async () => {
      for (const id of [exp.solDeBeto, '00000000-0000-4000-8000-000000000000', 'no-es-uuid']) {
        const r = await parchar('ana', id, { estado: 'atendida' }).expect(404);
        expect(r.body).toEqual({ codigo: 'SOLICITUD_NO_ENCONTRADA', mensaje: 'No encontramos esa solicitud.' });
      }
      expect(
        await cuenta(`SELECT count(*) AS n FROM experiencia_solicitudes WHERE id = $1 AND estado = 'nueva'`, [
          exp.solDeBeto,
        ]),
      ).toBe(1);
    });
  });

  // ───────────────────────── registro con rol anfitrión ─────────────────────────

  describe('POST /auth/register con rol anfitrion (E1)', () => {
    const registrar = (cuerpo: object) => http.post(`${API}/auth/register`).send(cuerpo);
    const registro = (email: string, extra: Record<string, unknown> = {}) => ({
      nombre: 'Rosa Pineda',
      email,
      telefono: '+57 311 555 0199',
      password: 'clave-segura-1',
      rol: 'anfitrion',
      municipioId: mun.Bucaramanga,
      ...extra,
    });

    it('crea el usuario con el rol y su establecimiento en revisión, en la misma operación', async () => {
      const r = await registrar(registro('rosa@correo.test', { finca: 'Glamping Los Alpes' })).expect(201);
      expect(r.body.usuario.roles).toEqual(['anfitrion']);
      const [e] = await sql<Record<string, unknown>>('SELECT * FROM establecimientos WHERE usuario_id = $1', [
        r.body.usuario.id,
      ]);
      expect(e).toMatchObject({
        nombre: 'Glamping Los Alpes',
        slug: 'glamping-los-alpes',
        tipo: 'finca_productiva',
        estado: 'pendiente',
        municipio_id: mun.Bucaramanga,
        telefono: '+57 311 555 0199',
        verificado: false,
      });
      const g = (
        await http
          .get(`${API}/anfitrion/establecimiento`)
          .set({ Authorization: `Bearer ${r.body.accessToken}` })
          .expect(200)
      ).body as Gestion;
      expect(g.id).toBe(e.id);
      expect(g.propietario!.email).toBe('rosa@correo.test');
    });

    it('sin `finca` el establecimiento se llama «Establecimiento de {nombre}» y un slug repetido recibe sufijo', async () => {
      await registrar(registro('rosa2@correo.test', { nombre: 'Rosa Doble' })).expect(201);
      await registrar(registro('rosa3@correo.test', { nombre: 'Rosa Doble' })).expect(201);
      const filas = await sql<{ nombre: string; slug: string }>(
        `SELECT nombre, slug FROM establecimientos WHERE nombre = 'Establecimiento de Rosa Doble' ORDER BY slug`,
      );
      expect(filas.map((f) => f.slug)).toEqual(['establecimiento-de-rosa-doble', 'establecimiento-de-rosa-doble-2']);
    });

    it('si el correo ya existe falla entero y no deja un establecimiento huérfano', async () => {
      const antes = await cuenta('SELECT count(*) AS n FROM establecimientos');
      const r = await registrar(registro('rosa@correo.test', { finca: 'Otra Finca' })).expect(409);
      expect(r.body.codigo).toBe('EMAIL_EN_USO');
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos')).toBe(antes);
    });

    it('un municipio inexistente falla entero', async () => {
      const antes = await cuenta('SELECT count(*) AS n FROM establecimientos');
      await registrar(registro('rosa4@correo.test', { municipioId: '00000000-0000-4000-8000-000000000000' })).expect(
        404,
      );
      expect(await cuenta('SELECT count(*) AS n FROM establecimientos')).toBe(antes);
      expect(await cuenta(`SELECT count(*) AS n FROM usuarios WHERE email = 'rosa4@correo.test'`)).toBe(0);
    });

    it('un rol fuera de comprador, vendedor o anfitrion sigue siendo 400', async () => {
      expect((await registrar(registro('x@correo.test', { rol: 'admin' })).expect(400)).body.codigo).toBe(
        'VALIDACION_FALLIDA',
      );
    });
  });

  // ───────────────────────── límites por IP (DEBE IR AL FINAL) ─────────────────────────

  // El contador del limitador es por clase + handler + IP y no se reinicia dentro del minuto: con el límite en 1, la ruta
  // queda bloqueada para el resto del archivo. Por eso estas pruebas van al final.
  describe('límites por IP', () => {
    it('superar THROTTLE_SOLICITUDES_LIMIT responde 429 DEMASIADAS_SOLICITUDES', async () => {
      vi.stubEnv('THROTTLE_SOLICITUDES_LIMIT', '1');
      try {
        const url = `${API}/experiencias/establecimientos/glamping-montana/solicitudes`;
        // el contador ya acumula las peticiones anteriores del minuto: basta con que la segunda quede bloqueada
        await http.post(url).send(cuerpoSolicitud());
        const r = await http.post(url).send(cuerpoSolicitud()).expect(429);
        expect(r.body.codigo).toBe('DEMASIADAS_SOLICITUDES');
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('superar THROTTLE_EVENTOS_LIMIT responde 429 DEMASIADAS_SOLICITUDES', async () => {
      vi.stubEnv('THROTTLE_EVENTOS_LIMIT', '1');
      try {
        const url = `${API}/experiencias/establecimientos/glamping-montana/eventos`;
        await http.post(url).send({ tipo: 'vista' });
        const r = await http.post(url).send({ tipo: 'vista' }).expect(429);
        expect(r.body.codigo).toBe('DEMASIADAS_SOLICITUDES');
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});
