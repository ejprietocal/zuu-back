/**
 * Pruebas e2e del núcleo de Membresías: planes públicos (P1), «Mi membresía» (U1–U3) y administración de planes,
 * configuración, aprobación, pagos, resumen e ingresos (A1–A13). Corren en una BASE DESECHABLE propia, por eso pueden crear
 * planes y membresías sin afectar los conteos fijos de las demás pruebas. Contrato: docs/contrato-membresias.md.
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { diasEntre, hoyEnBogota, mesDe, mesesHasta, sumarDias, venceDesde } from '../src/modules/membresias/domain/vigencia.js';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';
import { cambiarRol, consultar, crearUsuario } from './helpers/profesionales.js';

const base = await crearBaseDesechable('membresias');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de membresías.\n');
}

const CLAVES_PLAN = [
  'codigo',
  'descripcion',
  'destacado',
  'id',
  'limiteFotos',
  'limitePublicaciones',
  'nombre',
  'orden',
  'permiteVideo',
  'precioMensual',
  'prioridad',
  'roles',
];
const CLAVES_PLAN_ADMIN = [...CLAVES_PLAN, 'activo', 'creadoEn', 'membresiasActivas'].sort();
const CLAVES_MEMBRESIA = [
  'aprobadaEn',
  'diasRestantes',
  'estado',
  'id',
  'inicioEn',
  'mensajeSolicitud',
  'motivo',
  'plan',
  'planId',
  'precioMensual',
  'solicitadaEn',
  'venceEn',
];
const CLAVES_MEMBRESIA_ADMIN = [...CLAVES_MEMBRESIA, 'entidad', 'notaAdmin', 'usuario'].sort();
const CLAVES_PAGO = [
  'creadoEn',
  'id',
  'membresiaId',
  'meses',
  'metodo',
  'monto',
  'pagadoEn',
  'periodoDesde',
  'periodoHasta',
  'referencia',
  'registradoPor',
];

interface Plan {
  id: string;
  codigo: string;
  nombre: string;
  precioMensual: number;
  roles: string[];
  activo?: boolean;
  membresiasActivas?: number;
}
interface Membresia {
  id: string;
  planId: string;
  plan: Plan;
  estado: string;
  precioMensual: number | null;
  inicioEn: string | null;
  venceEn: string | null;
  diasRestantes: number | null;
  aprobadaEn: string | null;
  motivo: string | null;
  mensajeSolicitud: string;
  usuario?: { id: string; nombre: string; email: string; rol: string };
  entidad?: string | null;
}
interface Pagina<T> {
  data: T[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}
interface Mia {
  rol: string;
  exigirMembresia: boolean;
  visible: boolean;
  vigente: Membresia | null;
  solicitud: Membresia | null;
  pagos: { monto: number; meses: number; metodo: string; periodoDesde: string; periodoHasta: string; registradoPor: string }[];
  uso: { publicaciones: { usadas: number; limite: number | null }; fotos: { limite: number | null }; video: boolean };
}

const HOY = hoyEnBogota();

const cuerpoPlan = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  nombre: 'Esencial',
  descripcion: 'Para empezar a mostrarte.',
  precioMensual: 19_900,
  roles: ['vendedor', 'anfitrion', 'profesional', 'transportador'],
  prioridad: 10,
  destacado: false,
  limitePublicaciones: 30,
  limiteFotos: 3,
  permiteVideo: false,
  orden: 1,
  ...extra,
});

const cuerpoPago = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  meses: 3,
  metodo: 'transferencia',
  monto: 89_700,
  referencia: 'TR-001',
  ...extra,
});

describe.skipIf(!base)('Membresías (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const plan: Record<string, Plan> = {};
  const m: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const sql = <T = Record<string, unknown>>(texto: string, parametros: unknown[] = []) =>
    consultar<T>(base!.pool, texto, parametros);
  const cuenta = async (texto: string, parametros: unknown[] = []): Promise<number> =>
    Number((await sql<{ n: string }>(texto, parametros))[0].n);

  const mia = async (quien: string) => (await http.get(`${API}/membresias/mia`).set(conToken(quien)).expect(200)).body as Mia;
  const solicitar = (quien: string, planId: string, extra: Record<string, unknown> = {}) =>
    http.post(`${API}/membresias/solicitudes`).set(conToken(quien)).send({ planId, ...extra });
  const lista = async (query = '') =>
    (await http.get(`${API}/admin/membresias${query}`).set(conToken('admin')).expect(200)).body as Pagina<Membresia>;
  const actuar = (id: string, cuerpo: object, quien = 'admin') =>
    http.patch(`${API}/admin/membresias/${id}`).set(conToken(quien)).send(cuerpo);
  const pagar = (id: string, cuerpo: object, quien = 'admin') =>
    http.post(`${API}/admin/membresias/${id}/pagos`).set(conToken(quien)).send(cuerpo);
  const asignar = (cuerpo: object, quien = 'admin') => http.post(`${API}/admin/membresias`).set(conToken(quien)).send(cuerpo);
  const config = (cuerpo: object) => http.put(`${API}/admin/membresias/config`).set(conToken('admin')).send(cuerpo);

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    const pool = base!.pool;
    // La base desechable arranca con la exigencia apagada (para las demás pruebas); aquí se prueba la plataforma como queda
    // por defecto en producción: sin membresía vigente no hay exposición.
    await pool.query('UPDATE membresia_config SET exigir_membresia = true WHERE id = 1');

    ids.ricardo = (await sql<{ id: string }>(`SELECT id FROM usuarios WHERE email = 'ricardo@san-isidro.demo.zuagroo.test'`))[0].id;
    ids.patricia = (await sql<{ id: string }>(`SELECT id FROM usuarios WHERE email = 'patricia@la-esperanza.demo.zuagroo.test'`))[0].id;
    ids.wilmer = (await sql<{ id: string }>(`SELECT id FROM usuarios WHERE email = 'wilmer@demo.zuagroo.test'`))[0].id;
    ids.carlos = (await sql<{ id: string }>(`SELECT id FROM usuarios WHERE email = 'carlos@demo.zuagroo.test'`))[0].id;
    ids.ana = await crearUsuario(pool, { nombre: 'Ana Rivera', email: 'ana@demo.zuagroo.test', rol: 'anfitrion' });
    ids.temporal = await crearUsuario(pool, { nombre: 'Temporal', email: 'temporal@demo.zuagroo.test', rol: 'vendedor' });

    for (const [clave, email] of [
      ['admin', 'admin@demo.zuagroo.test'],
      ['ricardo', 'ricardo@san-isidro.demo.zuagroo.test'],
      ['patricia', 'patricia@la-esperanza.demo.zuagroo.test'],
      ['wilmer', 'wilmer@demo.zuagroo.test'],
      ['comprador', 'carlos@demo.zuagroo.test'],
      ['ana', 'ana@demo.zuagroo.test'],
      ['temporal', 'temporal@demo.zuagroo.test'],
    ] as const)
      tokens[clave] = await iniciarSesion(app, email);
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  describe('acceso', () => {
    it('sin sesión, las rutas privadas responden NO_AUTENTICADO', async () => {
      for (const ruta of ['/membresias/mia', '/admin/membresias', '/admin/membresias/planes', '/admin/membresias/resumen']) {
        const r = await http.get(`${API}${ruta}`).expect(401);
        expect(r.body.codigo).toBe('NO_AUTENTICADO');
      }
      await http.post(`${API}/membresias/solicitudes`).send({}).expect(401);
      await http.delete(`${API}/membresias/solicitudes/mia`).expect(401);
    });

    it('un comprador o un administrador no tienen «Mi membresía»', async () => {
      for (const quien of ['comprador', 'admin']) {
        const r = await http.get(`${API}/membresias/mia`).set(conToken(quien)).expect(403);
        expect(r.body.codigo).toBe('SIN_PERMISO');
      }
    });

    it('un vendedor no entra a la administración de membresías', async () => {
      for (const ruta of ['/admin/membresias', '/admin/membresias/planes', '/admin/membresias/config', '/admin/membresias/resumen', '/admin/reportes/membresias']) {
        const r = await http.get(`${API}${ruta}`).set(conToken('ricardo')).expect(403);
        expect(r.body.codigo).toBe('SIN_PERMISO');
      }
      await http.post(`${API}/admin/membresias/planes`).set(conToken('ricardo')).send(cuerpoPlan()).expect(403);
      await http.put(`${API}/admin/membresias/config`).set(conToken('ricardo')).send({}).expect(403);
    });

    it('los planes públicos no piden sesión y al principio no hay ninguno', async () => {
      const r = await http.get(`${API}/membresias/planes`).expect(200);
      expect(r.body).toEqual([]);
    });
  });

  describe('planes (admin)', () => {
    it('crea un plan y genera su código del nombre', async () => {
      const r = await http.post(`${API}/admin/membresias/planes`).set(conToken('admin')).send(cuerpoPlan()).expect(201);
      expect(Object.keys(r.body).sort()).toEqual(CLAVES_PLAN_ADMIN);
      expect(r.body).toMatchObject({
        codigo: 'esencial',
        nombre: 'Esencial',
        precioMensual: 19_900,
        roles: ['vendedor', 'anfitrion', 'profesional', 'transportador'],
        activo: true,
        membresiasActivas: 0,
        limitePublicaciones: 30,
        limiteFotos: 3,
        permiteVideo: false,
      });
      plan.esencial = r.body;
    });

    it('crea los demás niveles (con límites, sin límites y para un solo rol)', async () => {
      const visible = await http
        .post(`${API}/admin/membresias/planes`)
        .set(conToken('admin'))
        .send(
          cuerpoPlan({
            nombre: 'Visible',
            precioMensual: 29_900,
            roles: ['profesional', 'vendedor', 'anfitrion'],
            prioridad: 50,
            limitePublicaciones: 150,
            limiteFotos: 8,
            permiteVideo: true,
            orden: 2,
          }),
        )
        .expect(201);
      // Los roles quedan en el orden del vocabulario, sin importar cómo llegaron.
      expect(visible.body.roles).toEqual(['vendedor', 'anfitrion', 'profesional']);
      plan.visible = visible.body;

      const premium = await http
        .post(`${API}/admin/membresias/planes`)
        .set(conToken('admin'))
        .send(
          cuerpoPlan({
            nombre: 'Premium',
            precioMensual: 39_900,
            prioridad: 90,
            destacado: true,
            limitePublicaciones: null,
            limiteFotos: 12,
            permiteVideo: true,
            orden: 3,
          }),
        )
        .expect(201);
      expect(premium.body).toMatchObject({ destacado: true, limitePublicaciones: null, limiteFotos: 12 });
      plan.premium = premium.body;

      const soloAnfitrion = await http
        .post(`${API}/admin/membresias/planes`)
        .set(conToken('admin'))
        .send(cuerpoPlan({ nombre: 'Solo anfitriones', precioMensual: 24_900, roles: ['anfitrion'], orden: 4 }))
        .expect(201);
      plan.soloAnfitrion = soloAnfitrion.body;
    });

    it('un nombre repetido recibe otro código y un plan inactivo no sale en el público', async () => {
      const r = await http.post(`${API}/admin/membresias/planes`).set(conToken('admin')).send(cuerpoPlan({ orden: 9 })).expect(201);
      expect(r.body.codigo).toBe('esencial-2');
      plan.inactivo = r.body;
      const off = await http
        .patch(`${API}/admin/membresias/planes/${plan.inactivo.id}`)
        .set(conToken('admin'))
        .send({ activo: false })
        .expect(200);
      expect(off.body.activo).toBe(false);
    });

    it('un precio fuera del rango como único error tiene su propio código', async () => {
      const r = await http.post(`${API}/admin/membresias/planes`).set(conToken('admin')).send(cuerpoPlan({ precioMensual: 10_000 })).expect(400);
      expect(r.body.codigo).toBe('PRECIO_FUERA_DE_RANGO');
      expect(r.body.detalles.precioMensual).toBe('El precio mensual debe estar entre $19.900 y $39.900');
      const alto = await http.post(`${API}/admin/membresias/planes`).set(conToken('admin')).send(cuerpoPlan({ precioMensual: 40_000 })).expect(400);
      expect(alto.body.codigo).toBe('PRECIO_FUERA_DE_RANGO');
    });

    it('con varios errores responde VALIDACION_FALLIDA con el detalle de cada campo', async () => {
      const r = await http
        .post(`${API}/admin/membresias/planes`)
        .set(conToken('admin'))
        .send(cuerpoPlan({ nombre: 'A', precioMensual: 5, roles: [], prioridad: 101, limitePublicaciones: 0, limiteFotos: 99 }))
        .expect(400);
      expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(r.body.detalles).sort()).toEqual(['limiteFotos', 'limitePublicaciones', 'nombre', 'precioMensual', 'prioridad', 'roles']);
    });

    it('rechaza la forma incorrecta de los datos (primera capa) y los roles ajenos (segunda)', async () => {
      const r = await http.post(`${API}/admin/membresias/planes`).set(conToken('admin')).send(cuerpoPlan({ precioMensual: '30000' })).expect(400);
      expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(r.body.detalles.precioMensual).toBe('Debe ser un número');
      const ajeno = await http.post(`${API}/admin/membresias/planes`).set(conToken('admin')).send(cuerpoPlan({ roles: ['vendedor', 'comprador'] })).expect(400);
      expect(ajeno.body.detalles['roles.1']).toBe('Rol no válido');
      await http.post(`${API}/admin/membresias/planes`).set(conToken('admin')).send({}).expect(400);
    });

    it('guarda los cambios de un plan (reemplazo total) y responde con el plan releído', async () => {
      const r = await http
        .put(`${API}/admin/membresias/planes/${plan.visible.id}`)
        .set(conToken('admin'))
        .send(cuerpoPlan({ nombre: 'Visible', descripcion: 'Más presencia.', precioMensual: 29_900, prioridad: 55, roles: ['vendedor', 'anfitrion', 'profesional'], limitePublicaciones: 150, limiteFotos: 8, permiteVideo: true, orden: 2 }))
        .expect(200);
      expect(r.body).toMatchObject({ id: plan.visible.id, codigo: 'visible', descripcion: 'Más presencia.', prioridad: 55 });
      plan.visible = r.body;
    });

    it('un id desconocido o que no es UUID es PLAN_NO_ENCONTRADO', async () => {
      for (const id of ['00000000-0000-4000-8000-000000000999', 'no-es-uuid']) {
        const put = await http.put(`${API}/admin/membresias/planes/${id}`).set(conToken('admin')).send(cuerpoPlan()).expect(404);
        expect(put.body.codigo).toBe('PLAN_NO_ENCONTRADO');
        await http.patch(`${API}/admin/membresias/planes/${id}`).set(conToken('admin')).send({ activo: true }).expect(404);
      }
    });

    it('el admin ve todos los planes (también los inactivos) en su orden', async () => {
      const r = await http.get(`${API}/admin/membresias/planes`).set(conToken('admin')).expect(200);
      expect((r.body as Plan[]).map((p) => p.codigo)).toEqual(['esencial', 'visible', 'premium', 'solo-anfitriones', 'esencial-2']);
      expect((r.body as Plan[]).find((p) => p.codigo === 'esencial-2')?.activo).toBe(false);
    });

    it('el público solo ve los activos y puede filtrar por rol', async () => {
      const todos = await http.get(`${API}/membresias/planes`).expect(200);
      expect((todos.body as Plan[]).map((p) => p.codigo)).toEqual(['esencial', 'visible', 'premium', 'solo-anfitriones']);
      expect(Object.keys(todos.body[0]).sort()).toEqual(CLAVES_PLAN);
      const vendedor = await http.get(`${API}/membresias/planes?rol=vendedor`).expect(200);
      expect((vendedor.body as Plan[]).map((p) => p.codigo)).toEqual(['esencial', 'visible', 'premium']);
      const anfitrion = await http.get(`${API}/membresias/planes?rol=anfitrion`).expect(200);
      expect(anfitrion.body).toHaveLength(4);
      const transportador = await http.get(`${API}/membresias/planes?rol=transportador`).expect(200);
      expect((transportador.body as Plan[]).map((p) => p.codigo)).toEqual(['esencial', 'premium']);
      const comprador = await http.get(`${API}/membresias/planes?rol=comprador`).expect(400);
      expect(comprador.body.codigo).toBe('VALIDACION_FALLIDA');
    });
  });

  describe('configuración (admin)', () => {
    it('trae el rango inicial y la exigencia de membresía', async () => {
      const r = await http.get(`${API}/admin/membresias/config`).set(conToken('admin')).expect(200);
      expect(r.body).toEqual({ precioMinimo: 19_900, precioMaximo: 39_900, exigirMembresia: true });
    });

    it('rechaza un máximo menor que el mínimo y valores que no son números', async () => {
      const r = await config({ precioMinimo: 40_000, precioMaximo: 30_000, exigirMembresia: true }).expect(400);
      expect(r.body.detalles.precioMaximo).toContain('no puede ser menor');
      const forma = await config({ precioMinimo: 'x', precioMaximo: 30_000, exigirMembresia: 'si' }).expect(400);
      expect(Object.keys(forma.body.detalles).sort()).toEqual(['exigirMembresia', 'precioMinimo']);
    });

    it('al ensanchar el rango se pueden crear planes más baratos, y al devolverlo no se re-validan los existentes', async () => {
      await config({ precioMinimo: 10_000, precioMaximo: 50_000, exigirMembresia: true }).expect(200);
      const piloto = await http
        .post(`${API}/admin/membresias/planes`)
        .set(conToken('admin'))
        .send(cuerpoPlan({ nombre: 'Piloto', precioMensual: 12_000, orden: 20 }))
        .expect(201);
      await http.patch(`${API}/admin/membresias/planes/${piloto.body.id}`).set(conToken('admin')).send({ activo: false }).expect(200);
      const vuelta = await config({ precioMinimo: 19_900, precioMaximo: 39_900, exigirMembresia: true }).expect(200);
      expect(vuelta.body).toEqual({ precioMinimo: 19_900, precioMaximo: 39_900, exigirMembresia: true });
      // El plan «Piloto» sigue existiendo aunque ya esté fuera del rango; editarlo sí exige el rango vigente.
      const editar = await http.put(`${API}/admin/membresias/planes/${piloto.body.id}`).set(conToken('admin')).send(cuerpoPlan({ nombre: 'Piloto', precioMensual: 12_000 })).expect(400);
      expect(editar.body.codigo).toBe('PRECIO_FUERA_DE_RANGO');
    });
  });

  describe('Mi membresía (usuario)', () => {
    it('sin membresía: no es visible, no tiene solicitud ni pagos y se ve su uso de límites', async () => {
      const r = await mia('ricardo');
      expect(Object.keys(r).sort()).toEqual(['exigirMembresia', 'pagos', 'rol', 'solicitud', 'uso', 'vigente', 'visible']);
      expect(r).toMatchObject({ rol: 'vendedor', exigirMembresia: true, visible: false, vigente: null, solicitud: null, pagos: [] });
      const productos = await cuenta(
        `SELECT count(*) AS n FROM productos p JOIN aliados a ON a.id = p.aliado_id WHERE a.usuario_id = $1 AND p.activo`,
        [ids.ricardo],
      );
      expect(r.uso).toEqual({ publicaciones: { usadas: productos, limite: null }, fotos: { limite: null }, video: true });
      expect(productos).toBeGreaterThan(0);
    });

    it('cada rol con oferta ve la suya', async () => {
      expect((await mia('wilmer')).rol).toBe('transportador');
      expect((await mia('ana')).rol).toBe('anfitrion');
    });

    it('solicita un plan que incluye su rol: queda «solicitada», sin precio ni vigencia', async () => {
      const r = await solicitar('ricardo', plan.visible.id, { mensaje: '  Quiero más visibilidad  ' }).expect(201);
      expect(Object.keys(r.body).sort()).toEqual(CLAVES_MEMBRESIA.sort());
      expect(r.body).toMatchObject({
        planId: plan.visible.id,
        estado: 'solicitada',
        mensajeSolicitud: 'Quiero más visibilidad',
        precioMensual: null,
        inicioEn: null,
        venceEn: null,
        diasRestantes: null,
        aprobadaEn: null,
        motivo: null,
      });
      expect(r.body.plan.nombre).toBe('Visible');
      m.ricardoSolicitud = r.body.id;
      const yo = await mia('ricardo');
      expect(yo.solicitud?.id).toBe(m.ricardoSolicitud);
      expect(yo.vigente).toBeNull();
      expect(yo.visible).toBe(false);
    });

    it('una segunda solicitud abierta es SOLICITUD_EXISTENTE', async () => {
      const r = await solicitar('ricardo', plan.premium.id).expect(409);
      expect(r.body.codigo).toBe('SOLICITUD_EXISTENTE');
    });

    it('un plan que no incluye su rol, uno inactivo o uno inexistente no se puede pedir', async () => {
      const otroRol = await solicitar('patricia', plan.soloAnfitrion.id).expect(409);
      expect(otroRol.body.codigo).toBe('PLAN_NO_DISPONIBLE');
      const inactivo = await solicitar('patricia', plan.inactivo.id).expect(409);
      expect(inactivo.body.codigo).toBe('PLAN_NO_DISPONIBLE');
      const noExiste = await solicitar('patricia', '00000000-0000-4000-8000-000000000999').expect(404);
      expect(noExiste.body.codigo).toBe('PLAN_NO_ENCONTRADO');
      const mal = await solicitar('patricia', 'no-es-uuid').expect(400);
      expect(mal.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(mal.body.detalles.planId).toBe('Identificador no válido');
      const largo = await solicitar('patricia', plan.esencial.id, { mensaje: 'x'.repeat(301) }).expect(400);
      expect(largo.body.detalles.mensaje).toBeDefined();
      expect(await cuenta(`SELECT count(*) AS n FROM membresias WHERE usuario_id = $1`, [ids.patricia])).toBe(0);
    });

    it('dos solicitudes simultáneas del mismo usuario: una gana y la otra recibe SOLICITUD_EXISTENTE', async () => {
      const [a, b] = await Promise.all([solicitar('patricia', plan.esencial.id), solicitar('patricia', plan.esencial.id)]);
      expect([a.status, b.status].sort((x, y) => x - y)).toEqual([201, 409]);
      const perdedora = a.status === 409 ? a : b;
      expect(perdedora.body.codigo).toBe('SOLICITUD_EXISTENTE');
      expect(await cuenta(`SELECT count(*) AS n FROM membresias WHERE usuario_id = $1 AND estado = 'solicitada'`, [ids.patricia])).toBe(1);
      m.patriciaSolicitud = (await sql<{ id: string }>(`SELECT id FROM membresias WHERE usuario_id = $1`, [ids.patricia]))[0].id;
    });

    it('retira su solicitud; retirarla de nuevo es SIN_SOLICITUD', async () => {
      await http.delete(`${API}/membresias/solicitudes/mia`).set(conToken('ricardo')).expect(204);
      expect((await mia('ricardo')).solicitud).toBeNull();
      const otra = await http.delete(`${API}/membresias/solicitudes/mia`).set(conToken('ricardo')).expect(404);
      expect(otra.body.codigo).toBe('SIN_SOLICITUD');
      const fila = (await sql<{ estado: string; motivo: string }>(`SELECT estado, motivo FROM membresias WHERE id = $1`, [m.ricardoSolicitud]))[0];
      expect(fila).toEqual({ estado: 'cancelada', motivo: 'Retirada por el usuario' });
    });

    it('el rol y el estado de la cuenta se leen de la base, no del token', async () => {
      await cambiarRol(base!.pool, ids.temporal, 'comprador');
      const sinRol = await http.get(`${API}/membresias/mia`).set(conToken('temporal')).expect(403);
      expect(sinRol.body.codigo).toBe('SIN_PERMISO');
      await http.post(`${API}/membresias/solicitudes`).set(conToken('temporal')).send({ planId: plan.esencial.id }).expect(403);

      await cambiarRol(base!.pool, ids.temporal, 'vendedor');
      await sql(`UPDATE usuarios SET activo = false WHERE id = $1`, [ids.temporal]);
      const inactivo = await http.get(`${API}/membresias/mia`).set(conToken('temporal')).expect(403);
      expect(inactivo.body.codigo).toBe('USUARIO_INACTIVO');
    });
  });

  describe('aprobación y vigencia (admin)', () => {
    it('la lista pone primero las solicitudes, con el usuario y el nombre de su negocio', async () => {
      await solicitar('ricardo', plan.visible.id).expect(201);
      const r = await lista('?estado=solicitada');
      expect(r.meta).toMatchObject({ page: 1, perPage: 20 });
      expect(r.data).toHaveLength(2);
      const ricardo = r.data.find((x) => x.usuario?.email === 'ricardo@san-isidro.demo.zuagroo.test');
      expect(Object.keys(ricardo as Membresia).sort()).toEqual(CLAVES_MEMBRESIA_ADMIN);
      expect(ricardo).toMatchObject({ estado: 'solicitada', entidad: 'Avícola San Isidro', usuario: { rol: 'vendedor' } });
      m.ricardo = (ricardo as Membresia).id;
      const todas = await lista();
      expect(todas.data[0].estado).toBe('solicitada');
    });

    it('al aprobar valida el pago campo por campo', async () => {
      const vacio = await actuar(m.ricardo, { accion: 'aprobar' }).expect(400);
      expect(vacio.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(vacio.body.detalles).sort()).toEqual(['meses', 'metodo', 'monto']);
      const cortesia = await actuar(m.ricardo, { accion: 'aprobar', ...cuerpoPago({ metodo: 'cortesia', monto: 5 }) }).expect(400);
      expect(cortesia.body.detalles.monto).toContain('cortesía');
      const futuro = await actuar(m.ricardo, { accion: 'aprobar', ...cuerpoPago({ pagadoEn: sumarDias(HOY, 1) }) }).expect(400);
      expect(futuro.body.detalles.pagadoEn).toBe('La fecha del pago no puede ser futura');
      const accion = await actuar(m.ricardo, { accion: 'regalar' }).expect(400);
      expect(accion.body.detalles.accion).toBe('Valor no permitido');
      // Nada se aprobó.
      expect(await cuenta(`SELECT count(*) AS n FROM membresias WHERE id = $1 AND estado = 'solicitada'`, [m.ricardo])).toBe(1);
      expect(await cuenta(`SELECT count(*) AS n FROM membresia_pagos`)).toBe(0);
    });

    it('una membresía inexistente o con un id que no es UUID es MEMBRESIA_NO_ENCONTRADA', async () => {
      for (const id of ['00000000-0000-4000-8000-000000000999', 'no-es-uuid']) {
        const r = await actuar(id, { accion: 'rechazar', motivo: 'No aplica' }).expect(404);
        expect(r.body.codigo).toBe('MEMBRESIA_NO_ENCONTRADA');
        await pagar(id, cuerpoPago()).expect(404);
        await http.get(`${API}/admin/membresias/${id}/pagos`).set(conToken('admin')).expect(404);
      }
    });

    it('aprueba: crea el pago, activa, copia el precio del plan y la vigencia vence el último día del periodo pagado', async () => {
      const r = await actuar(m.ricardo, { accion: 'aprobar', ...cuerpoPago(), nota: 'Tienda fundadora' }).expect(200);
      expect(Object.keys(r.body).sort()).toEqual(CLAVES_MEMBRESIA_ADMIN);
      const vence = venceDesde(HOY, 3);
      expect(r.body).toMatchObject({
        id: m.ricardo,
        estado: 'activa',
        precioMensual: 29_900,
        inicioEn: HOY,
        venceEn: vence,
        diasRestantes: diasEntre(HOY, vence),
        motivo: null,
        notaAdmin: 'Tienda fundadora',
      });
      expect(r.body.aprobadaEn).toEqual(expect.any(String));
      const pago = (await sql<Record<string, unknown>>(`SELECT * FROM membresia_pagos WHERE membresia_id = $1`, [m.ricardo]))[0];
      expect(pago).toMatchObject({ monto: 89_700, meses: 3, metodo: 'transferencia', referencia: 'TR-001' });
      expect(String(pago.registrado_por)).toBe((await sql<{ id: string }>(`SELECT id FROM usuarios WHERE email = 'admin@demo.zuagroo.test'`))[0].id);
    });

    it('«Mi membresía» pasa a ser visible, con su vigencia, su pago y sus límites', async () => {
      const r = await mia('ricardo');
      expect(r.visible).toBe(true);
      expect(r.solicitud).toBeNull();
      expect(r.vigente).toMatchObject({ id: m.ricardo, estado: 'activa', venceEn: venceDesde(HOY, 3) });
      expect(r.pagos).toHaveLength(1);
      expect(r.pagos[0]).toMatchObject({
        monto: 89_700,
        meses: 3,
        metodo: 'transferencia',
        periodoDesde: HOY,
        periodoHasta: venceDesde(HOY, 3),
        registradoPor: 'Marcela Quintero',
      });
      expect(Object.keys(r.pagos[0]).sort()).toEqual(CLAVES_PAGO);
      expect(r.uso.publicaciones.limite).toBe(150);
      expect(r.uso.fotos.limite).toBe(8);
      expect(r.uso.video).toBe(true);
    });

    it('la función SQL de exposición sigue a la membresía vigente', async () => {
      const [fila] = await sql<{ expone: boolean; prioridad: number; destacada: boolean }>(
        `SELECT membresia_expone($1) AS expone, membresia_prioridad($1) AS prioridad, membresia_destacada($1) AS destacada`,
        [ids.ricardo],
      );
      expect(fila).toEqual({ expone: true, prioridad: 55, destacada: false });
      const [sin] = await sql<{ expone: boolean }>(`SELECT membresia_expone($1) AS expone`, [ids.patricia]);
      expect(sin.expone).toBe(false);
    });

    it('aprobar otra vez, o rechazar lo ya aprobado, es ESTADO_INVALIDO', async () => {
      const a = await actuar(m.ricardo, { accion: 'aprobar', ...cuerpoPago() }).expect(409);
      expect(a.body.codigo).toBe('ESTADO_INVALIDO');
      expect(a.body.mensaje).toContain('ya está activa');
      const r = await actuar(m.ricardo, { accion: 'rechazar', motivo: 'Ya no aplica' }).expect(409);
      expect(r.body.codigo).toBe('ESTADO_INVALIDO');
      expect(await cuenta(`SELECT count(*) AS n FROM membresia_pagos WHERE membresia_id = $1`, [m.ricardo])).toBe(1);
    });

    it('el plan cuenta sus membresías vigentes', async () => {
      const r = await http.get(`${API}/admin/membresias/planes`).set(conToken('admin')).expect(200);
      expect((r.body as Plan[]).find((p) => p.codigo === 'visible')?.membresiasActivas).toBe(1);
      expect((r.body as Plan[]).find((p) => p.codigo === 'premium')?.membresiasActivas).toBe(0);
    });

    it('rechaza una solicitud con motivo; el usuario puede volver a pedir', async () => {
      const corto = await actuar(m.patriciaSolicitud, { accion: 'rechazar', motivo: 'no' }).expect(400);
      expect(corto.body.detalles.motivo).toBeDefined();
      const r = await actuar(m.patriciaSolicitud, { accion: 'rechazar', motivo: 'Faltan los datos de la tienda' }).expect(200);
      expect(r.body).toMatchObject({ estado: 'rechazada', motivo: 'Faltan los datos de la tienda', venceEn: null });
      const yo = await mia('patricia');
      expect(yo.solicitud).toBeNull();
      expect(yo.visible).toBe(false);
      const otra = await solicitar('patricia', plan.esencial.id).expect(201);
      m.patriciaSolicitud = otra.body.id;
    });

    it('con una membresía vigente, pedir el mismo plan es MEMBRESIA_VIGENTE y pedir otro es un cambio de nivel', async () => {
      const igual = await solicitar('ricardo', plan.visible.id).expect(409);
      expect(igual.body.codigo).toBe('MEMBRESIA_VIGENTE');
      const cambio = await solicitar('ricardo', plan.premium.id, { mensaje: 'Subo de nivel' }).expect(201);
      m.ricardoPremium = cambio.body.id;
      // Hasta aprobar, la anterior sigue vigente.
      const yo = await mia('ricardo');
      expect(yo.vigente?.id).toBe(m.ricardo);
      expect(yo.solicitud?.id).toBe(m.ricardoPremium);
      expect(yo.visible).toBe(true);
    });

    it('aprobar el cambio de nivel cancela la membresía anterior', async () => {
      const r = await actuar(m.ricardoPremium, { accion: 'aprobar', ...cuerpoPago({ meses: 1, metodo: 'nequi', monto: 39_900 }) }).expect(200);
      expect(r.body).toMatchObject({ estado: 'activa', precioMensual: 39_900, venceEn: venceDesde(HOY, 1) });
      const anterior = (await sql<{ estado: string; motivo: string }>(`SELECT estado, motivo FROM membresias WHERE id = $1`, [m.ricardo]))[0];
      expect(anterior).toEqual({ estado: 'cancelada', motivo: 'Cambio de nivel' });
      const yo = await mia('ricardo');
      expect(yo.vigente?.plan.nombre).toBe('Premium');
      expect(yo.uso.publicaciones.limite).toBeNull();
      expect(yo.uso.fotos.limite).toBe(12);
      expect(yo.pagos).toHaveLength(2);
      m.ricardo = m.ricardoPremium;
    });

    it('registrar un pago en una membresía vigente la extiende desde el día siguiente a su vencimiento', async () => {
      const antes = venceDesde(HOY, 1);
      const r = await pagar(m.ricardo, { meses: 2, metodo: 'efectivo', monto: 79_800, referencia: 'RC-77' }).expect(201);
      expect(Object.keys(r.body).sort()).toEqual(CLAVES_PAGO);
      expect(r.body).toMatchObject({
        membresiaId: m.ricardo,
        monto: 79_800,
        meses: 2,
        metodo: 'efectivo',
        referencia: 'RC-77',
        periodoDesde: sumarDias(antes, 1),
        periodoHasta: venceDesde(sumarDias(antes, 1), 2),
        registradoPor: 'Marcela Quintero',
      });
      const fila = (await lista('?estado=activa')).data.find((x) => x.id === m.ricardo);
      expect(fila?.venceEn).toBe(r.body.periodoHasta);
    });

    it('si ya venció, el pago cuenta desde hoy y la membresía vuelve a estar activa', async () => {
      await sql(`UPDATE membresias SET inicio_en = $2::date - 40, vence_en = $2::date - 5 WHERE id = $1`, [m.ricardo, HOY]);
      const vencida = await mia('ricardo');
      expect(vencida.vigente).toMatchObject({ estado: 'vencida', diasRestantes: -5 });
      expect(vencida.visible).toBe(false);
      expect((await lista('?estado=vencida')).data.map((x) => x.id)).toContain(m.ricardo);
      expect((await lista('?estado=activa')).data.map((x) => x.id)).not.toContain(m.ricardo);

      const r = await pagar(m.ricardo, { meses: 1, metodo: 'daviplata', monto: 39_900 }).expect(201);
      expect(r.body).toMatchObject({ periodoDesde: HOY, periodoHasta: venceDesde(HOY, 1) });
      const yo = await mia('ricardo');
      expect(yo.vigente).toMatchObject({ estado: 'activa', venceEn: venceDesde(HOY, 1) });
      expect(yo.visible).toBe(true);
    });

    it('el historial de pagos de una membresía va del más reciente al más antiguo', async () => {
      const r = await http.get(`${API}/admin/membresias/${m.ricardo}/pagos`).set(conToken('admin')).expect(200);
      expect(r.body).toHaveLength(3);
      expect(Object.keys(r.body[0]).sort()).toEqual(CLAVES_PAGO);
      expect(r.body.map((p: { metodo: string }) => p.metodo)).toEqual(['daviplata', 'efectivo', 'nequi']);
    });

    it('cancelar exige un motivo, quita la exposición y bloquea nuevos pagos', async () => {
      const corto = await actuar(m.ricardo, { accion: 'cancelar', motivo: 'no' }).expect(400);
      expect(corto.body.detalles.motivo).toBeDefined();
      const r = await actuar(m.ricardo, { accion: 'cancelar', motivo: 'Incumplió las condiciones de uso' }).expect(200);
      expect(r.body).toMatchObject({ estado: 'cancelada', motivo: 'Incumplió las condiciones de uso' });
      const yo = await mia('ricardo');
      expect(yo.vigente).toBeNull();
      expect(yo.visible).toBe(false);
      const pago = await pagar(m.ricardo, cuerpoPago()).expect(409);
      expect(pago.body.codigo).toBe('ESTADO_INVALIDO');
      const otra = await actuar(m.ricardo, { accion: 'cancelar', motivo: 'Una vez más' }).expect(409);
      expect(otra.body.codigo).toBe('ESTADO_INVALIDO');
      // Una solicitud no se cancela: se rechaza.
      const sol = await actuar(m.patriciaSolicitud, { accion: 'cancelar', motivo: 'No se puede' }).expect(409);
      expect(sol.body.mensaje).toContain('«rechazar»');
    });
  });

  describe('asignación directa (admin)', () => {
    it('no se asigna a quien no tiene un rol con oferta ni a un usuario inexistente', async () => {
      const comprador = await asignar({ usuarioId: ids.carlos, planId: plan.esencial.id, ...cuerpoPago({ metodo: 'cortesia', monto: 0 }) }).expect(409);
      expect(comprador.body.codigo).toBe('USUARIO_SIN_ROL_ELEGIBLE');
      const nadie = await asignar({ usuarioId: '00000000-0000-4000-8000-000000000999', planId: plan.esencial.id, ...cuerpoPago() }).expect(404);
      expect(nadie.body.codigo).toBe('USUARIO_NO_ENCONTRADO');
      const planInexistente = await asignar({ usuarioId: ids.ana, planId: '00000000-0000-4000-8000-000000000999', ...cuerpoPago() }).expect(404);
      expect(planInexistente.body.codigo).toBe('PLAN_NO_ENCONTRADO');
      const otroRol = await asignar({ usuarioId: ids.wilmer, planId: plan.soloAnfitrion.id, ...cuerpoPago() }).expect(409);
      expect(otroRol.body.codigo).toBe('PLAN_NO_DISPONIBLE');
      const mal = await asignar({ usuarioId: ids.ana, planId: plan.soloAnfitrion.id, ...cuerpoPago({ metodo: 'cortesia', monto: 100 }) }).expect(400);
      expect(mal.body.detalles.monto).toContain('cortesía');
      const forma = await asignar({ usuarioId: 'no-es-uuid', planId: plan.esencial.id }).expect(400);
      expect(forma.body.detalles.usuarioId).toBe('Identificador no válido');
      expect(await cuenta(`SELECT count(*) AS n FROM membresias WHERE usuario_id IN ($1, $2, $3)`, [ids.carlos, ids.ana, ids.wilmer])).toBe(0);
    });

    it('una cortesía de 6 meses deja la membresía activa de inmediato', async () => {
      const r = await asignar({ usuarioId: ids.ana, planId: plan.soloAnfitrion.id, ...cuerpoPago({ meses: 6, metodo: 'cortesia', monto: 0, referencia: 'Aliado fundador' }), nota: 'Programa fundadores' }).expect(201);
      expect(Object.keys(r.body).sort()).toEqual(CLAVES_MEMBRESIA_ADMIN);
      expect(r.body).toMatchObject({
        estado: 'activa',
        precioMensual: 24_900,
        inicioEn: HOY,
        venceEn: venceDesde(HOY, 6),
        notaAdmin: 'Programa fundadores',
        usuario: { email: 'ana@demo.zuagroo.test', rol: 'anfitrion' },
      });
      const yo = await mia('ana');
      expect(yo.visible).toBe(true);
      expect(yo.pagos).toHaveLength(1);
      expect(yo.pagos[0]).toMatchObject({ monto: 0, metodo: 'cortesia', meses: 6 });
    });

    it('el admin puede asignar un plan inactivo (por ejemplo, uno de fundadores)', async () => {
      const r = await asignar({ usuarioId: ids.wilmer, planId: plan.inactivo.id, ...cuerpoPago({ meses: 1, monto: 19_900 }) }).expect(201);
      expect(r.body.plan.id).toBe(plan.inactivo.id);
      expect((await mia('wilmer')).vigente?.estado).toBe('activa');
    });

    it('al asignar, la solicitud abierta queda atendida y la membresía anterior se cancela', async () => {
      const r = await asignar({ usuarioId: ids.patricia, planId: plan.visible.id, ...cuerpoPago({ meses: 2, monto: 59_800 }) }).expect(201);
      const solicitud = (await sql<{ estado: string; motivo: string }>(`SELECT estado, motivo FROM membresias WHERE id = $1`, [m.patriciaSolicitud]))[0];
      expect(solicitud).toEqual({ estado: 'cancelada', motivo: 'Atendida por el administrador' });
      expect((await mia('patricia')).solicitud).toBeNull();

      const premium = await asignar({ usuarioId: ids.patricia, planId: plan.premium.id, ...cuerpoPago({ meses: 1, monto: 39_900 }) }).expect(201);
      const anterior = (await sql<{ estado: string; motivo: string }>(`SELECT estado, motivo FROM membresias WHERE id = $1`, [r.body.id]))[0];
      expect(anterior).toEqual({ estado: 'cancelada', motivo: 'Cambio de nivel' });
      m.patricia = premium.body.id;
      expect(await cuenta(`SELECT count(*) AS n FROM membresias WHERE usuario_id = $1 AND estado = 'activa'`, [ids.patricia])).toBe(1);
    });
  });

  describe('lista y filtros (admin)', () => {
    it('filtra por rol, plan, texto y estado, y pagina', async () => {
      const total = await cuenta(`SELECT count(*) AS n FROM membresias`);
      const todas = await lista();
      expect(todas.meta.total).toBe(total);

      const vendedores = await lista('?rol=vendedor');
      expect(vendedores.data.every((x) => x.usuario?.rol === 'vendedor')).toBe(true);
      expect(vendedores.data.length).toBeGreaterThan(0);
      const porPlan = await lista(`?planId=${plan.premium.id}`);
      expect(porPlan.data.every((x) => x.planId === plan.premium.id)).toBe(true);
      expect(porPlan.data.length).toBe(await cuenta(`SELECT count(*) AS n FROM membresias WHERE plan_id = $1`, [plan.premium.id]));
      const texto = await lista('?q=ricardo');
      expect(texto.data.length).toBeGreaterThan(0);
      expect(texto.data.every((x) => x.usuario?.email.includes('ricardo'))).toBe(true);
      const negocio = await lista('?q=Esperanza');
      expect(negocio.data.some((x) => x.usuario?.email.startsWith('patricia'))).toBe(true);
      expect((await lista('?q=zzzz-no-existe')).data).toEqual([]);

      const pag1 = await lista('?perPage=2&page=1');
      const pag2 = await lista('?perPage=2&page=2');
      expect(pag1.data).toHaveLength(2);
      expect(pag1.meta).toMatchObject({ page: 1, perPage: 2, total, totalPages: Math.ceil(total / 2) });
      expect(pag2.data.map((x) => x.id)).not.toEqual(pag1.data.map((x) => x.id));
    });

    it('«por vencer» muestra las vigentes que vencen en 30 días o menos', async () => {
      await sql(`UPDATE membresias SET vence_en = $2::date + 45 WHERE id = $1`, [m.patricia, HOY]);
      expect((await lista('?porVencer=true')).data.map((x) => x.id)).not.toContain(m.patricia);
      await sql(`UPDATE membresias SET vence_en = $2::date + 10 WHERE id = $1`, [m.patricia, HOY]);
      const r = await lista('?porVencer=true');
      expect(r.data.map((x) => x.id)).toContain(m.patricia);
      expect(r.data.every((x) => x.estado === 'activa' && (x.diasRestantes as number) <= 30)).toBe(true);
      await sql(`UPDATE membresias SET vence_en = $2::date + 45 WHERE id = $1`, [m.patricia, HOY]);
    });

    it('rechaza filtros fuera del vocabulario', async () => {
      for (const q of ['?estado=eterna', '?rol=comprador', '?planId=x', '?perPage=101', '?porVencer=quizas']) {
        const r = await http.get(`${API}/admin/membresias${q}`).set(conToken('admin')).expect(400);
        expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      }
    });
  });

  describe('resumen, ingresos y panel general (admin)', () => {
    it('el resumen cuenta activas, MRR e ingresos del mes, y trae la serie de 12 meses', async () => {
      const r = (await http.get(`${API}/admin/membresias/resumen`).set(conToken('admin')).expect(200)).body;
      expect(Object.keys(r).sort()).toEqual(['activas', 'generadoEn', 'ingresosMes', 'mrr', 'porPlan', 'porRol', 'porVencer', 'serie', 'solicitudes', 'vencidas']);
      const vigentes = await cuenta(`SELECT count(*) AS n FROM membresias WHERE estado = 'activa' AND vence_en >= $1::date`, [HOY]);
      const mrr = await cuenta(`SELECT COALESCE(sum(precio_mensual), 0) AS n FROM membresias WHERE estado = 'activa' AND vence_en >= $1::date`, [HOY]);
      const ingresos = await cuenta(`SELECT COALESCE(sum(monto), 0) AS n FROM membresia_pagos WHERE to_char(pagado_en, 'YYYY-MM') = $1`, [mesDe(HOY)]);
      expect(r.activas).toBe(vigentes);
      expect(r.activas).toBeGreaterThanOrEqual(3);
      expect(r.mrr).toBe(mrr);
      expect(r.ingresosMes).toBe(ingresos);
      expect(r.ingresosMes).toBeGreaterThan(0);
      expect(r.serie).toHaveLength(12);
      expect(r.serie.map((s: { periodo: string }) => s.periodo)).toEqual(mesesHasta(mesDe(HOY), 12));
      expect(r.serie.at(-1)).toEqual({ periodo: mesDe(HOY), ingresos });
      expect(r.porRol.map((x: { rol: string }) => x.rol)).toEqual(['vendedor', 'anfitrion', 'profesional', 'transportador']);
      expect(r.porRol.reduce((s: number, x: { activas: number }) => s + x.activas, 0)).toBe(vigentes);
      expect(r.porPlan.map((x: { nombre: string }) => x.nombre)).toContain('Premium');
      expect(r.porPlan.reduce((s: number, x: { mrr: number }) => s + x.mrr, 0)).toBe(mrr);
      expect(r.solicitudes).toBe(await cuenta(`SELECT count(*) AS n FROM membresias WHERE estado = 'solicitada'`));
      expect(r.vencidas).toBe(0);
    });

    it('el reporte suma los pagos por mes, plan y rol (por defecto, los últimos 12 meses)', async () => {
      const r = (await http.get(`${API}/admin/reportes/membresias`).set(conToken('admin')).expect(200)).body;
      expect(Object.keys(r).sort()).toEqual(['desde', 'hasta', 'pagos', 'porMes', 'porPlan', 'porRol', 'total']);
      const total = await cuenta(`SELECT COALESCE(sum(monto), 0) AS n FROM membresia_pagos`);
      const cantidad = await cuenta(`SELECT count(*) AS n FROM membresia_pagos`);
      expect(r).toMatchObject({ desde: mesesHasta(mesDe(HOY), 12)[0], hasta: mesDe(HOY), total, pagos: cantidad });
      expect(r.porMes).toHaveLength(12);
      expect(r.porMes.at(-1)).toEqual({ periodo: mesDe(HOY), ingresos: total, pagos: cantidad });
      expect(r.porPlan.reduce((s: number, x: { ingresos: number }) => s + x.ingresos, 0)).toBe(total);
      const ordenado = r.porPlan.map((x: { ingresos: number }) => x.ingresos);
      expect(ordenado).toEqual([...ordenado].sort((a: number, b: number) => b - a));
      expect(r.porRol).toHaveLength(4);
      expect(r.porRol.reduce((s: number, x: { ingresos: number }) => s + x.ingresos, 0)).toBe(total);
    });

    it('un rango sin pagos devuelve ceros, y un periodo mal escrito es PERIODO_INVALIDO', async () => {
      const vacio = (await http.get(`${API}/admin/reportes/membresias?desde=2020-01&hasta=2020-03`).set(conToken('admin')).expect(200)).body;
      expect(vacio).toMatchObject({ desde: '2020-01', hasta: '2020-03', total: 0, pagos: 0, porPlan: [] });
      expect(vacio.porMes).toEqual([
        { periodo: '2020-01', ingresos: 0, pagos: 0 },
        { periodo: '2020-02', ingresos: 0, pagos: 0 },
        { periodo: '2020-03', ingresos: 0, pagos: 0 },
      ]);
      for (const q of ['?desde=2026-13', '?desde=2026-05&hasta=2026-03', '?desde=2010-01&hasta=2026-11']) {
        const r = await http.get(`${API}/admin/reportes/membresias${q}`).set(conToken('admin')).expect(400);
        expect(r.body.codigo).toBe('PERIODO_INVALIDO');
      }
    });

    it('el panel general suma el bloque de membresías y lo pendiente de aprobar', async () => {
      const panel = (await http.get(`${API}/admin/resumen`).set(conToken('admin')).expect(200)).body;
      const resumen = (await http.get(`${API}/admin/membresias/resumen`).set(conToken('admin')).expect(200)).body;
      expect(panel.membresias).toEqual({
        activas: resumen.activas,
        porVencer: resumen.porVencer,
        solicitudes: resumen.solicitudes,
        ingresosMes: resumen.ingresosMes,
        mrr: resumen.mrr,
      });
      const porAprobar = await cuenta(`SELECT count(*) AS n FROM membresias m JOIN usuarios u ON u.id = m.usuario_id WHERE m.estado = 'solicitada' AND u.activo`);
      expect(panel.atencion.membresiasPorAprobar).toBe(porAprobar);
      // Ya no hay comisiones en el panel.
      expect(panel).not.toHaveProperty('comisiones');
      expect(panel.atencion).not.toHaveProperty('comisionesPorLiquidar');
    });
  });

  describe('sin exigir membresía', () => {
    it('con el interruptor apagado todo es visible y no hay límites', async () => {
      const antes = await mia('ricardo');
      expect(antes.visible).toBe(false);
      await config({ precioMinimo: 19_900, precioMaximo: 39_900, exigirMembresia: false }).expect(200);
      const r = await mia('ricardo');
      expect(r.exigirMembresia).toBe(false);
      expect(r.visible).toBe(true);
      expect(r.uso.publicaciones.limite).toBeNull();
      expect(r.uso.fotos.limite).toBeNull();
      expect(r.uso.video).toBe(true);
      // Aunque Patricia tenga Premium, sin exigencia no hay prioridad ni insignia.
      const [fila] = await sql<{ prioridad: number; destacada: boolean }>(`SELECT membresia_prioridad($1) AS prioridad, membresia_destacada($1) AS destacada`, [ids.patricia]);
      expect(fila).toEqual({ prioridad: 0, destacada: false });
      await config({ precioMinimo: 19_900, precioMaximo: 39_900, exigirMembresia: true }).expect(200);
      expect((await mia('ricardo')).visible).toBe(false);
      const [con] = await sql<{ prioridad: number; destacada: boolean }>(`SELECT membresia_prioridad($1) AS prioridad, membresia_destacada($1) AS destacada`, [ids.patricia]);
      expect(con).toEqual({ prioridad: 90, destacada: true });
    });
  });

  describe('documentación', () => {
    it('Swagger lista las rutas de membresías', async () => {
      const r = await http.get('/api/docs-json').expect(200);
      const rutas = Object.keys(r.body.paths);
      for (const ruta of [
        '/api/v1/membresias/planes',
        '/api/v1/membresias/mia',
        '/api/v1/membresias/solicitudes',
        '/api/v1/membresias/solicitudes/mia',
        '/api/v1/admin/membresias',
        '/api/v1/admin/membresias/planes',
        '/api/v1/admin/membresias/planes/{id}',
        '/api/v1/admin/membresias/config',
        '/api/v1/admin/membresias/resumen',
        '/api/v1/admin/membresias/{id}',
        '/api/v1/admin/membresias/{id}/pagos',
        '/api/v1/admin/reportes/membresias',
      ])
        expect(rutas).toContain(ruta);
    });
  });
});
