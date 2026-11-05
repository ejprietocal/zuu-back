/**
 * Pruebas e2e: la app Nest completa (guardas, pipes, filtro de errores, Swagger) contra el PostgreSQL local ya
 * migrado y sembrado. Solo hacen lecturas y peticiones que se rechazan antes de escribir, así que se pueden repetir
 * sin ensuciar los datos de demostración. Si la base no responde, se omiten (con aviso) en lugar de fallar.
 *
 *   docker compose up -d && npm run migration:run && npm run seed && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configurarApp, configurarSwagger } from '../src/app.setup.js';
import { cargarEntornoDeArchivo } from '../src/config/entorno.js';
import { crearPool } from '../src/database/pool.js';

async function baseDisponible(): Promise<boolean> {
  const pool = crearPool(cargarEntornoDeArchivo());
  try {
    const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM pedidos');
    return rows[0].n > 0;
  } catch {
    return false;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

const hayBase = await baseDisponible();
if (!hayBase) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] PostgreSQL no responde o no está sembrado: se omiten las pruebas e2e.\n');
}

const API = '/api/v1';
const CLAVE = 'demo1234';

describe.skipIf(!hayBase)('API Zu-Agroo (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};

  const login = async (email: string): Promise<string> => {
    const res = await request(app.getHttpServer())
      .post(`${API}/auth/login`)
      .send({ email, password: CLAVE })
      .expect(200);
    return res.body.accessToken as string;
  };
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    configurarSwagger(app);
    await app.init();
    http = request(app.getHttpServer());

    tokens.admin = await login('admin@demo.zuagroo.test');
    tokens.vendedor = await login('ricardo@san-isidro.demo.zuagroo.test');
    tokens.otroVendedor = await login('sandra@rio-bravo.demo.zuagroo.test');
    tokens.comprador = await login('carlos@demo.zuagroo.test');
    tokens.profesional = await login('camila@demo.zuagroo.test');
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('infraestructura', () => {
    it('GET /health confirma que la API y PostgreSQL responden', async () => {
      const res = await http.get(`${API}/health`).expect(200);
      expect(res.body).toMatchObject({ estado: 'ok', baseDeDatos: 'ok' });
    });

    it('envía cabeceras de seguridad (helmet) y permite CORS al front de Angular', async () => {
      const res = await http.get(`${API}/health`).set('Origin', 'http://localhost:4200').expect(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:4200');
    });

    it('Swagger responde en /api/docs y documenta el contrato', async () => {
      await http.get('/api/docs').expect(200).expect('Content-Type', /html/);
      const res = await http.get('/api/docs-json').expect(200);
      expect(Object.keys(res.body.paths)).toEqual(
        expect.arrayContaining([`${API}/auth/login`, `${API}/productos`, `${API}/pedidos/{id}/estado`]),
      );
    });

    it('una ruta inexistente responde con el error estándar en español', async () => {
      const res = await http.get(`${API}/no-existe`).expect(404);
      expect(res.body).toEqual({ codigo: 'RECURSO_NO_ENCONTRADO', mensaje: 'No encontramos lo que buscas.' });
    });
  });

  describe('catálogo público', () => {
    it('GET /categorias devuelve las 7 categorías', async () => {
      const res = await http.get(`${API}/categorias`).expect(200);
      expect(res.body).toHaveLength(7);
      expect(res.body[0]).toMatchObject({ slug: 'avicultura', nombre: 'Avicultura' });
    });

    it('GET /departamentos y /municipios', async () => {
      expect((await http.get(`${API}/departamentos`).expect(200)).body).toHaveLength(3);
      const municipios = (await http.get(`${API}/municipios`).expect(200)).body as {
        nombre: string;
        departamentoNombre: string;
      }[];
      expect(municipios).toHaveLength(8);
      expect(municipios.find((m) => m.nombre === 'Rionegro')?.departamentoNombre).toBe('Antioquia');
    });

    it('GET /productos devuelve los 30 productos, paginados', async () => {
      const res = await http.get(`${API}/productos?perPage=100`).expect(200);
      expect(res.body.meta).toEqual({ page: 1, perPage: 100, total: 30, totalPages: 1 });
      expect(res.body.data).toHaveLength(30);

      const pagina = await http.get(`${API}/productos?page=2&perPage=12`).expect(200);
      expect(pagina.body.meta).toEqual({ page: 2, perPage: 12, total: 30, totalPages: 3 });
      expect(pagina.body.data).toHaveLength(12);
    });

    it('filtra por categoría', async () => {
      const res = await http.get(`${API}/productos?categoria=avicultura&perPage=100`).expect(200);
      expect(res.body.meta.total).toBeGreaterThan(0);
      expect(res.body.meta.total).toBeLessThan(30);
      for (const p of res.body.data) expect(p.categoriaSlug).toBe('avicultura');
    });

    it('busca por texto sin importar tildes ni mayúsculas', async () => {
      const a = await http.get(`${API}/productos?q=HUEVO&perPage=100`).expect(200);
      expect(a.body.meta.total).toBeGreaterThan(0);
      for (const p of a.body.data) expect(JSON.stringify(p).toLowerCase()).toContain('huevo');
      const b = await http.get(`${API}/productos?q=pisc%C3%ADcola`).expect(200);
      const c = await http.get(`${API}/productos?q=piscicola`).expect(200);
      expect(b.body.meta.total).toBe(c.body.meta.total);
      expect(c.body.meta.total).toBeGreaterThan(0);
    });

    it('con municipio de entrega añade distancia y costo de envío estimado', async () => {
      const municipios = (await http.get(`${API}/municipios`)).body as { id: string; nombre: string }[];
      const bucaramanga = municipios.find((m) => m.nombre === 'Bucaramanga')!;
      const res = await http.get(`${API}/productos?municipio=${bucaramanga.id}&perPage=100`).expect(200);
      const conCobertura = res.body.data.filter((p: { cubreMunicipio: boolean }) => p.cubreMunicipio);
      expect(conCobertura.length).toBeGreaterThan(0);
      expect(conCobertura[0]).toEqual(
        expect.objectContaining({ distanciaKm: expect.any(Number), costoEnvioEstimado: expect.any(Number) }),
      );
      const soloLlegan = await http
        .get(`${API}/productos?municipio=${bucaramanga.id}&soloCobertura=true&perPage=100`)
        .expect(200);
      expect(soloLlegan.body.meta.total).toBe(conCobertura.length);
    });

    it('valida los parámetros con mensajes en español', async () => {
      const res = await http.get(`${API}/productos?page=0&perPage=500&orden=raro`).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(res.body.detalles).toMatchObject({
        page: 'Debe ser 1 o mayor',
        perPage: 'Máximo 100 por página',
        orden: 'Orden no permitido',
      });
    });

    it('GET /productos/:slug trae unidades, precios por volumen e inventario', async () => {
      const res = await http.get(`${API}/productos/huevo-aa-cubeta-x30-san-isidro`).expect(200);
      expect(res.body.aliado.slug).toBe('san-isidro');
      expect(res.body.unidades[0]).toMatchObject({ abreviatura: 'cubeta', precio: 16500, esPrincipal: true });
      expect(res.body.unidades[0].preciosVolumen.length).toBeGreaterThan(0);
      expect(res.body.unidades[0].inventario).toEqual(
        expect.objectContaining({ cantidad: expect.any(Number), umbralBajo: expect.any(Number) }),
      );
      // también por UUID
      await http.get(`${API}/productos/${res.body.id}`).expect(200);
    });

    it('un producto inexistente responde PRODUCTO_NO_ENCONTRADO', async () => {
      const res = await http.get(`${API}/productos/no-existe`).expect(404);
      expect(res.body).toEqual({ codigo: 'PRODUCTO_NO_ENCONTRADO', mensaje: 'Este producto ya no está disponible.' });
    });

    it('GET /productos/:id/comparar ordena los proveedores por costo total', async () => {
      const municipios = (await http.get(`${API}/municipios`)).body as { id: string; nombre: string }[];
      const rionegro = municipios.find((m) => m.nombre === 'Rionegro')!;
      const res = await http
        .get(`${API}/productos/huevo-aa-cubeta-x30-san-isidro/comparar?municipio=${rionegro.id}&cantidad=50`)
        .expect(200);
      expect(res.body).toMatchObject({ grupo: 'huevo-aa-cubeta', cantidad: 50, unidadAbreviatura: 'cubeta' });
      expect(res.body.ofertas.length).toBeGreaterThan(1);
      // Primero las que llegan y tienen stock, de menor a mayor costo total (luego las sin stock suficiente y las que no llegan).
      type Oferta = { costoTotal: number | null; cubreMunicipio: boolean; disponible: boolean };
      const aptas = (res.body.ofertas as Oferta[])
        .filter((o) => o.cubreMunicipio && o.disponible)
        .map((o) => o.costoTotal as number);
      expect(aptas.length).toBeGreaterThan(0);
      expect(aptas).toEqual(aptas.toSorted((a, b) => a - b));
      expect((res.body.ofertas as Oferta[]).slice(0, aptas.length).every((o) => o.cubreMunicipio && o.disponible)).toBe(
        true,
      );
      expect(res.body.ofertas.filter((o: { esMejor: boolean }) => o.esMejor)).toHaveLength(1);
      expect(res.body.ofertas[0].esMejor).toBe(true);
    });

    it('comparar exige el municipio de entrega', async () => {
      const res = await http.get(`${API}/productos/huevo-aa-cubeta-x30-san-isidro/comparar`).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(res.body.detalles).toHaveProperty('municipio');
    });

    it('GET /aliados lista las 6 tiendas aprobadas y oculta la pendiente', async () => {
      const res = await http.get(`${API}/aliados`).expect(200);
      expect(res.body).toHaveLength(6);
      await http.get(`${API}/aliados/campo-verde`).expect(404);
      const detalle = await http.get(`${API}/aliados/san-isidro`).expect(200);
      expect(detalle.body.cobertura.length).toBeGreaterThan(0);
    });

    it('la tienda pendiente solo la ve su administrador', async () => {
      await http.get(`${API}/aliados/campo-verde`).set(conToken('admin')).expect(200);
      await http.get(`${API}/aliados/campo-verde`).set(conToken('comprador')).expect(404);
    });
  });

  describe('autenticación', () => {
    it('POST /auth/login devuelve access + refresh y el usuario sin datos sensibles', async () => {
      const res = await http
        .post(`${API}/auth/login`)
        .send({ email: 'ADMIN@demo.zuagroo.test', password: CLAVE })
        .expect(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.refreshToken).toEqual(expect.any(String));
      expect(res.body.expiraEn).toBeGreaterThan(0);
      expect(res.body.usuario).toMatchObject({ email: 'admin@demo.zuagroo.test', roles: ['admin'], activo: true });
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    });

    it('rechaza credenciales inválidas con CREDENCIALES_INVALIDAS', async () => {
      const res = await http
        .post(`${API}/auth/login`)
        .send({ email: 'admin@demo.zuagroo.test', password: 'incorrecta' })
        .expect(401);
      expect(res.body).toEqual({ codigo: 'CREDENCIALES_INVALIDAS', mensaje: 'Correo o contraseña incorrectos.' });
      const inexistente = await http
        .post(`${API}/auth/login`)
        .send({ email: 'nadie@demo.zuagroo.test', password: CLAVE })
        .expect(401);
      expect(inexistente.body.codigo).toBe('CREDENCIALES_INVALIDAS');
    });

    it('valida el cuerpo del login', async () => {
      const res = await http.post(`${API}/auth/login`).send({ email: 'no-es-correo', extra: 'x' }).expect(400);
      expect(res.body.detalles).toMatchObject({ email: 'Correo no válido', password: 'Obligatorio' });
    });

    it('GET /auth/me devuelve el usuario del token; sin token, NO_AUTENTICADO', async () => {
      const res = await http.get(`${API}/auth/me`).set(conToken('vendedor')).expect(200);
      expect(res.body).toMatchObject({ email: 'ricardo@san-isidro.demo.zuagroo.test', roles: ['vendedor'] });
      expect(res.body.aliadoId).toEqual(expect.any(String));
      const sin = await http.get(`${API}/auth/me`).expect(401);
      expect(sin.body).toEqual({ codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' });
      await http.get(`${API}/auth/me`).set('Authorization', 'Bearer token.falso.x').expect(401);
    });

    it('POST /auth/refresh renueva la sesión y no acepta un token de acceso', async () => {
      const sesion = (
        await http.post(`${API}/auth/login`).send({ email: 'luz@demo.zuagroo.test', password: CLAVE }).expect(200)
      ).body;
      const nueva = await http.post(`${API}/auth/refresh`).send({ refreshToken: sesion.refreshToken }).expect(200);
      expect(nueva.body.usuario.email).toBe('luz@demo.zuagroo.test');
      const mal = await http.post(`${API}/auth/refresh`).send({ refreshToken: sesion.accessToken }).expect(401);
      expect(mal.body.codigo).toBe('SESION_EXPIRADA');
      // y un refresh token tampoco sirve para llamar a la API
      await http.get(`${API}/auth/me`).set('Authorization', `Bearer ${sesion.refreshToken}`).expect(401);
    });

    it('POST /auth/register rechaza un correo ya registrado y una clave débil', async () => {
      const existente = {
        nombre: 'Prueba',
        email: 'carlos@demo.zuagroo.test',
        telefono: '+57 300 000 0000',
        password: 'una-clave-larga',
        rol: 'comprador',
        municipioId: '869a65af-1b8c-529b-a6cd-d47b73efd805',
      };
      const dup = await http.post(`${API}/auth/register`).send(existente).expect(409);
      expect(dup.body.codigo).toBe('EMAIL_EN_USO');
      const debil = await http
        .post(`${API}/auth/register`)
        .send({ ...existente, email: 'nuevo@demo.zuagroo.test', password: '123' })
        .expect(400);
      expect(debil.body.codigo).toBe('CLAVE_DEBIL');
      const rolAdmin = await http
        .post(`${API}/auth/register`)
        .send({ ...existente, rol: 'admin' })
        .expect(400);
      expect(rolAdmin.body.detalles).toHaveProperty('rol');
    });
  });

  describe('pedidos', () => {
    type PedidoApi = {
      id: string;
      codigo: string;
      estado: string;
      aliadoNombre: string;
      compradorNombre: string;
      comision?: Record<string, number | string>;
    };

    it('el administrador ve los 10 pedidos', async () => {
      const res = await http.get(`${API}/pedidos?perPage=100`).set(conToken('admin')).expect(200);
      expect(res.body.meta.total).toBe(10);
      expect(new Set(res.body.data.map((p: PedidoApi) => p.estado)).size).toBe(8);
    });

    it('el vendedor ve solo los de su tienda', async () => {
      const res = await http.get(`${API}/pedidos?perPage=100`).set(conToken('vendedor')).expect(200);
      expect(res.body.meta.total).toBeGreaterThan(0);
      expect(res.body.meta.total).toBeLessThan(10);
      for (const p of res.body.data as PedidoApi[]) expect(p.aliadoNombre).toBe('Avícola San Isidro');
    });

    it('el comprador ve solo los suyos', async () => {
      const res = await http.get(`${API}/pedidos?perPage=100`).set(conToken('comprador')).expect(200);
      expect(res.body.meta.total).toBeGreaterThan(0);
      for (const p of res.body.data as PedidoApi[]) expect(p.compradorNombre).toBe('Carlos Muñoz');
    });

    it('filtra por uno o varios estados', async () => {
      const res = await http.get(`${API}/pedidos?estado=creado,aceptado`).set(conToken('admin')).expect(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      for (const p of res.body.data as PedidoApi[]) expect(['creado', 'aceptado']).toContain(p.estado);
      await http.get(`${API}/pedidos?estado=inventado`).set(conToken('admin')).expect(400);
    });

    it('los roles sin acceso a pedidos reciben SIN_PERMISO y sin token, NO_AUTENTICADO', async () => {
      const res = await http.get(`${API}/pedidos`).set(conToken('profesional')).expect(403);
      expect(res.body).toEqual({ codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' });
      await http.get(`${API}/pedidos`).expect(401);
    });

    it('ZA-2026-0002: venta $2.000.000, comisión 3 % = $60.000, neto $1.940.000', async () => {
      const res = await http.get(`${API}/pedidos/ZA-2026-0002`).set(conToken('admin')).expect(200);
      expect(res.body).toMatchObject({ codigo: 'ZA-2026-0002', subtotal: 2000000, estado: 'entregado' });
      expect(res.body.comision).toMatchObject({ porcentaje: 3, valor: 60000, netoAliado: 1940000 });
      expect(res.body.items.length).toBeGreaterThan(0);
    });

    it('un pedido de otra tienda se ve como no encontrado', async () => {
      const propios = (await http.get(`${API}/pedidos?perPage=100`).set(conToken('vendedor'))).body.data as PedidoApi[];
      const todos = (await http.get(`${API}/pedidos?perPage=100`).set(conToken('admin'))).body.data as PedidoApi[];
      const ajeno = todos.find((p) => !propios.some((x) => x.id === p.id))!;
      const res = await http.get(`${API}/pedidos/${ajeno.id}`).set(conToken('vendedor')).expect(404);
      expect(res.body).toEqual({ codigo: 'PEDIDO_NO_ENCONTRADO', mensaje: 'No encontramos ese pedido.' });
      await http.get(`${API}/pedidos/${ajeno.id}/eventos`).set(conToken('vendedor')).expect(404);
    });

    it('GET /pedidos/:id/eventos devuelve la línea de tiempo en orden', async () => {
      const res = await http.get(`${API}/pedidos/ZA-2026-0002/eventos`).set(conToken('admin')).expect(200);
      const eventos = res.body as { estadoAnterior: string | null; estado: string; creadoEn: string }[];
      expect(eventos[0]).toMatchObject({ estadoAnterior: null, estado: 'creado' });
      expect(eventos.at(-1)?.estado).toBe('entregado');
      expect(eventos.map((e) => e.creadoEn)).toEqual(eventos.map((e) => e.creadoEn).sort());
    });

    it('PATCH /pedidos/:id/estado rechaza una transición inválida con TRANSICION_INVALIDA', async () => {
      const creado = (
        (await http.get(`${API}/pedidos?estado=creado`).set(conToken('admin'))).body.data as PedidoApi[]
      )[0];
      const res = await http
        .patch(`${API}/pedidos/${creado.id}/estado`)
        .set(conToken('admin'))
        .send({ estado: 'entregado' })
        .expect(409);
      expect(res.body).toEqual({
        codigo: 'TRANSICION_INVALIDA',
        mensaje: 'No puedes pasar este pedido de «Creado» a «Entregado».',
      });
      // el pedido no cambió ni sumó eventos
      const despues = (await http.get(`${API}/pedidos/${creado.id}`).set(conToken('admin'))).body as PedidoApi;
      expect(despues.estado).toBe('creado');
    });

    it('PATCH respeta el rol: el comprador no puede aceptar su propio pedido', async () => {
      const suyo = (
        (await http.get(`${API}/pedidos?estado=creado`).set(conToken('comprador'))).body.data as PedidoApi[]
      )[0];
      if (!suyo) return;
      const res = await http
        .patch(`${API}/pedidos/${suyo.id}/estado`)
        .set(conToken('comprador'))
        .send({ estado: 'aceptado' })
        .expect(409);
      expect(res.body.codigo).toBe('TRANSICION_INVALIDA');
    });

    it('PATCH exige la nota al rechazar', async () => {
      const creado = (
        (await http.get(`${API}/pedidos?estado=creado`).set(conToken('admin'))).body.data as PedidoApi[]
      )[0];
      const res = await http
        .patch(`${API}/pedidos/${creado.id}/estado`)
        .set(conToken('admin'))
        .send({ estado: 'rechazado' })
        .expect(400);
      expect(res.body).toMatchObject({ codigo: 'NOTA_REQUERIDA', detalles: { nota: 'Obligatorio' } });
    });

    it('PATCH valida el cuerpo y un pedido ajeno responde 404', async () => {
      const res = await http
        .patch(`${API}/pedidos/ZA-2026-0002/estado`)
        .set(conToken('admin'))
        .send({ estado: 'volando' })
        .expect(400);
      expect(res.body.detalles).toHaveProperty('estado');
      await http
        .patch(`${API}/pedidos/ZA-2099-0001/estado`)
        .set(conToken('admin'))
        .send({ estado: 'aceptado' })
        .expect(404);
    });

    it('los eventos de pedido son inmutables también a nivel de base de datos', async () => {
      const pool = crearPool(cargarEntornoDeArchivo());
      try {
        await expect(pool.query(`UPDATE pedido_eventos SET nota = 'x'`)).rejects.toMatchObject({ code: '23000' });
        await expect(pool.query('DELETE FROM pedido_eventos')).rejects.toThrow(/solo inserción/);
        await expect(pool.query('TRUNCATE pedido_eventos')).rejects.toThrow(/solo inserción/);
      } finally {
        await pool.end();
      }
    });
  });

  describe('comisiones y liquidaciones', () => {
    it('el administrador ve las 10 comisiones', async () => {
      const res = await http.get(`${API}/comisiones?perPage=100`).set(conToken('admin')).expect(200);
      expect(res.body.meta.total).toBe(10);
      const c = res.body.data.find((x: { pedidoCodigo: string }) => x.pedidoCodigo === 'ZA-2026-0002');
      expect(c).toMatchObject({ base: 2000000, porcentaje: 3, valor: 60000, netoAliado: 1940000 });
    });

    it('el vendedor ve solo las de su tienda; filtra por estado y periodo', async () => {
      const res = await http.get(`${API}/comisiones?perPage=100`).set(conToken('vendedor')).expect(200);
      for (const c of res.body.data) expect(c.aliadoNombre).toBe('Avícola San Isidro');
      const anuladas = await http.get(`${API}/comisiones?estado=anulada`).set(conToken('admin')).expect(200);
      for (const c of anuladas.body.data) expect(c.estado).toBe('anulada');
      await http.get(`${API}/comisiones?periodo=2026-13`).set(conToken('admin')).expect(400);
    });

    it('GET /liquidaciones', async () => {
      const admin = await http.get(`${API}/liquidaciones`).set(conToken('admin')).expect(200);
      expect(admin.body).toHaveLength(2);
      const propia = await http.get(`${API}/liquidaciones`).set(conToken('vendedor')).expect(200);
      expect(propia.body).toHaveLength(1);
      expect(propia.body[0].aliadoNombre).toBe('Avícola San Isidro');
    });

    it('el comprador no tiene acceso', async () => {
      const res = await http.get(`${API}/comisiones`).set(conToken('comprador')).expect(403);
      expect(res.body.codigo).toBe('SIN_PERMISO');
      await http.get(`${API}/liquidaciones`).set(conToken('comprador')).expect(403);
    });
  });

  describe('esqueleto del contrato (501)', () => {
    it('los endpoints pendientes responden 501 «Pendiente de implementar en la Etapa 1»', async () => {
      const esperado = { codigo: 'NO_IMPLEMENTADO', mensaje: 'Pendiente de implementar en la Etapa 1.' };
      expect((await http.get(`${API}/admin/usuarios`).set(conToken('admin')).expect(501)).body).toEqual(esperado);
      expect((await http.get(`${API}/favoritos`).set(conToken('comprador')).expect(501)).body).toEqual(esperado);
      expect((await http.get(`${API}/cotizaciones`).set(conToken('comprador')).expect(501)).body).toEqual(esperado);
      expect((await http.get(`${API}/mi-tienda/resumen`).set(conToken('vendedor')).expect(501)).body).toEqual(esperado);
    });

    it('los permisos ya se aplican en el esqueleto', async () => {
      await http.get(`${API}/admin/usuarios`).set(conToken('comprador')).expect(403);
      await http.get(`${API}/mi-tienda/resumen`).set(conToken('comprador')).expect(403);
      await http.get(`${API}/admin/usuarios`).expect(401);
    });

    it('los DTO del esqueleto ya validan', async () => {
      const res = await http.post(`${API}/pedidos`).set(conToken('comprador')).send({ items: [] }).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(res.body.detalles).toHaveProperty('aliadoId');
    });
  });
});
