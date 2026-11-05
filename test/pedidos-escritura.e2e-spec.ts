/**
 * Pruebas e2e de ESCRITURA: crear pedidos y cotizaciones, el flujo comprador → vendedor, favoritos, listas recurrentes,
 * `PATCH /auth/me` y los ajustes de productos.
 *
 * Como estas pruebas modifican datos (un pedido nuevo no se puede borrar: `pedido_eventos` es solo-inserción), NO corren
 * sobre la base de desarrollo: cada ejecución crea una base desechable `<DB_NAME>_e2e_escritura` en el mismo servidor
 * PostgreSQL, la migra y la siembra, y la elimina al terminar. Así se pueden repetir sin ensuciar los datos de demostración
 * ni chocar con las demás pruebas e2e (que cuentan pedidos y comisiones). Si el servidor no responde, se omiten con aviso.
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Pool } from 'pg';
import { DatabaseService } from '../src/database/database.service.js';
import { configurarApp } from '../src/app.setup.js';
import { cargarEntornoDeArchivo } from '../src/config/entorno.js';
import { ejecutarMigraciones, esMigracionDeDatosDemo } from '../src/database/migrador.js';
import { crearPool } from '../src/database/pool.js';
import { sembrar } from '../src/database/seeds/seed-runner.js';

const entorno = cargarEntornoDeArchivo();
const NOMBRE_BASE = `${entorno.DB_NAME}_e2e_escritura`;

async function servidorDisponible(): Promise<boolean> {
  const pool = crearPool({ ...entorno, DB_NAME: 'postgres' });
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

const hayServidor = await servidorDisponible();
if (!hayServidor) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e escritura] PostgreSQL no responde: se omiten las pruebas.\n');
}

const API = '/api/v1';
const CLAVE = 'demo1234';
const ANIO = new Date().getFullYear();
const rellenar = (n: number) => String(n).padStart(4, '0');

// ───────── formas mínimas de las respuestas ─────────
interface Unidad {
  id: string;
  nombre: string;
  abreviatura: string;
  precio: number;
  preciosVolumen: { cantidadMinima: number; precio: number }[];
  inventario: { cantidad: number };
}
interface Producto {
  id: string;
  slug: string;
  nombre: string;
  aliadoId: string;
  categoriaId: string;
  grupoComparacion: string;
  destacado: boolean;
  unidades: Unidad[];
  distanciaKm?: number;
  cubreMunicipio?: boolean;
  costoEnvioEstimado?: number;
}
interface Pedido {
  id: string;
  codigo: string;
  origen: string;
  estado: string;
  compradorNombre: string;
  aliadoId: string;
  items: { productoId: string; unidadId: string; cantidad: number; precioUnitario: number; subtotal: number }[];
  subtotal: number;
  costoTransporte: number;
  total: number;
  metodoPago: string;
  direccionEntrega: string;
  notas?: string;
  comision?: { porcentaje: number; valor: number; netoAliado: number; estado: string };
}
interface Cotizacion {
  id: string;
  codigo: string;
  estado: string;
  pedidoId?: string;
  items: unknown[];
  subtotal: number;
  transporteEstimado: number;
  totalEstimado: number;
  creadoEn: string;
  vigenteHasta: string;
  notas?: string;
}
interface Municipio {
  id: string;
  nombre: string;
}
interface Aliado {
  id: string;
  slug: string;
  cobertura: { municipioId: string }[];
}

describe.skipIf(!hayServidor)('escritura (base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let maestro: Pool;
  let base: Pool;
  const tokens: Record<string, string> = {};

  const como = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const login = async (email: string): Promise<string> =>
    (
      (await http.post(`${API}/auth/login`).send({ email, password: CLAVE }).expect(200)).body as {
        accessToken: string;
      }
    ).accessToken;
  const errorDe = (res: { body: { codigo: string } }) => res.body.codigo;

  // datos de referencia (se descubren en beforeAll)
  let rionegro: Municipio;
  let bucaramanga: Municipio;
  let sanIsidro: Aliado;
  let sinCobertura: Aliado;
  let productos: Producto[];
  let huevo: Producto;
  let concentrado: Producto;
  let ajeno: Producto;
  /** Mayor consecutivo ya sembrado en el año en curso (los códigos nuevos siguen desde ahí). */
  let sembradosPedidos: number;
  let sembradosCotizaciones: number;
  const codigoPedido = (n: number) => `ZA-${ANIO}-${rellenar(sembradosPedidos + n)}`;
  const codigoCotizacion = (n: number) => `CT-${ANIO}-${rellenar(sembradosCotizaciones + n)}`;

  const stock = async (unidadId: string): Promise<number> =>
    (
      await base.query<{ cantidad: number }>('SELECT cantidad FROM inventarios WHERE producto_unidad_id = $1::uuid', [
        unidadId,
      ])
    ).rows[0].cantidad;

  const nuevoPedido = (extra: Record<string, unknown> = {}) => ({
    aliadoId: sanIsidro.id,
    municipioEntregaId: rionegro.id,
    direccionEntrega: 'Finca El Roble, vereda Cimarronas',
    metodoPago: 'transferencia',
    items: [{ productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 12 }],
    ...extra,
  });

  beforeAll(async () => {
    maestro = crearPool({ ...entorno, DB_NAME: 'postgres' });
    maestro.on('error', () => undefined);
    if (!/^[a-z0-9_]+$/i.test(NOMBRE_BASE)) throw new Error(`Nombre de base no permitido: ${NOMBRE_BASE}`);
    await maestro.query(`DROP DATABASE IF EXISTS "${NOMBRE_BASE}" WITH (FORCE)`);
    await maestro.query(`CREATE DATABASE "${NOMBRE_BASE}"`);
    base = crearPool({ ...entorno, DB_NAME: NOMBRE_BASE });
    base.on('error', () => undefined);
    // Las pruebas cuentan con el juego de datos pequeño (seeds/data): sin la migración de datos de demostración (0100),
    // aunque `INCLUIR_DATOS_DEMO` no esté en `false` en el entorno de quien las corre.
    await ejecutarMigraciones(base, 'up', { excluir: esMigracionDeDatosDemo });
    await sembrar(base, 4);
    const maximo = async (tabla: string, prefijo: string): Promise<number> =>
      (
        await base.query<{ n: number }>(
          `SELECT COALESCE(max(substring(codigo FROM '[0-9]+$')::int), 0)::int AS n FROM ${tabla} WHERE codigo LIKE '${prefijo}-${ANIO}-%'`,
        )
      ).rows[0].n;
    sembradosPedidos = await maximo('pedidos', 'ZA');
    sembradosCotizaciones = await maximo('cotizaciones', 'CT');

    // La app Nest debe conectarse a la base desechable, nunca a la de desarrollo. `ConfigModule.forRoot` lee el entorno
    // cuando se evalúa `AppModule`, así que se fija DB_NAME ANTES de importarlo (por eso el import es dinámico).
    process.env.DB_NAME = NOMBRE_BASE;
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    const conectadaA = await app.get(DatabaseService).fila<{ actual: string }>('SELECT current_database() AS actual');
    if (conectadaA?.actual !== NOMBRE_BASE) {
      await app.close();
      throw new Error(
        `La app quedó conectada a «${conectadaA?.actual}» y no a «${NOMBRE_BASE}»: se aborta sin escribir.`,
      );
    }
    http = request(app.getHttpServer());

    for (const [quien, email] of Object.entries({
      admin: 'admin@demo.zuagroo.test',
      vendedor: 'ricardo@san-isidro.demo.zuagroo.test',
      otroVendedor: 'sandra@rio-bravo.demo.zuagroo.test',
      carlos: 'carlos@demo.zuagroo.test',
      luz: 'luz@demo.zuagroo.test',
      jhon: 'jhon@demo.zuagroo.test',
      profesional: 'camila@demo.zuagroo.test',
    }))
      tokens[quien] = await login(email);

    const municipios = (await http.get(`${API}/municipios`)).body as Municipio[];
    rionegro = municipios.find((m) => m.nombre === 'Rionegro')!;
    bucaramanga = municipios.find((m) => m.nombre === 'Bucaramanga')!;
    const aliados = (await http.get(`${API}/aliados`)).body as Aliado[];
    sanIsidro = aliados.find((a) => a.slug === 'san-isidro')!;
    sinCobertura = aliados.find((a) => !a.cobertura.some((c) => c.municipioId === rionegro.id))!;

    productos = (await http.get(`${API}/productos?municipio=${rionegro.id}&perPage=100`)).body.data as Producto[];
    const deSanIsidro = productos.filter((p) => p.aliadoId === sanIsidro.id);
    huevo = deSanIsidro.find((p) => p.slug === 'huevo-aa-cubeta-x30-san-isidro')!;
    concentrado = deSanIsidro.find((p) => p.nombre.startsWith('Concentrado'))!;
    ajeno = productos.find((p) => p.aliadoId !== sanIsidro.id)!;
  });

  afterAll(async () => {
    await app?.close();
    await base?.end().catch(() => undefined);
    // Espera a que PostgreSQL cierre las conexiones (el cierre del pool es asíncrono) antes de borrar la base.
    for (let intento = 0; intento < 20; intento++) {
      const abiertas = await maestro
        ?.query<{ n: number }>('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = $1', [NOMBRE_BASE])
        .then((r) => r.rows[0].n)
        .catch(() => 0);
      if (!abiertas) break;
      await new Promise((resolver) => setTimeout(resolver, 100));
    }
    await maestro?.query(`DROP DATABASE IF EXISTS "${NOMBRE_BASE}" WITH (FORCE)`).catch(() => undefined);
    await maestro?.end().catch(() => undefined);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe('POST /pedidos', () => {
    it('crea el pedido «Creado» con precio por volumen, transporte, comisión pendiente y evento inicial', async () => {
      const antes = await stock(huevo.unidades[0].id);
      const res = await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send(
          nuevoPedido({
            notas: '  Entregar en la mañana ',
            items: [
              { productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 12 },
              { productoId: concentrado.id, unidadId: concentrado.unidades[0].id, cantidad: 1 },
            ],
          }),
        )
        .expect(201);
      const pedido = res.body as Pedido;

      expect(pedido.codigo).toBe(codigoPedido(1));
      expect(pedido).toMatchObject({
        origen: 'carrito',
        estado: 'creado',
        compradorNombre: 'Carlos Muñoz',
        metodoPago: 'transferencia',
        notas: 'Entregar en la mañana',
        direccionEntrega: 'Finca El Roble, vereda Cimarronas',
        costoTransporte: 8000,
      });
      // 12 cubetas caen en el tramo de 10 (16.200), no en el precio base (16.500).
      expect(pedido.items[0]).toMatchObject({ cantidad: 12, precioUnitario: 16_200, subtotal: 194_400 });
      expect(pedido.items[1]).toMatchObject({ cantidad: 1, precioUnitario: concentrado.unidades[0].precio });
      const subtotal = 194_400 + concentrado.unidades[0].precio;
      expect(pedido.subtotal).toBe(subtotal);
      expect(pedido.total).toBe(subtotal + 8000);
      // Comisión congelada: regla global 3 %.
      expect(pedido.comision).toMatchObject({
        porcentaje: 3,
        valor: Math.round(subtotal * 0.03),
        netoAliado: subtotal - Math.round(subtotal * 0.03),
        estado: 'pendiente',
      });

      const eventos = (await http.get(`${API}/pedidos/${pedido.id}/eventos`).set(como('carlos')).expect(200)).body as {
        estadoAnterior: string | null;
        estado: string;
        actorRol: string;
        actorNombre: string;
      }[];
      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({
        estadoAnterior: null,
        estado: 'creado',
        actorRol: 'comprador',
        actorNombre: 'Carlos Muñoz',
      });
      // El inventario solo se descuenta al confirmar.
      expect(await stock(huevo.unidades[0].id)).toBe(antes);
      // Todavía no hay pago.
      expect((await http.get(`${API}/pedidos/${pedido.id}/pagos`).set(como('carlos')).expect(200)).body).toEqual([]);
    });

    it('el pedido nuevo aparece al comprador, al vendedor de la tienda y al admin; no a otra tienda', async () => {
      const codigo = codigoPedido(1);
      const delComprador = (await http.get(`${API}/pedidos?perPage=100`).set(como('carlos')).expect(200)).body
        .data as Pedido[];
      expect(delComprador.map((p) => p.codigo)).toContain(codigo);
      expect(delComprador[0].codigo).toBe(codigo); // más reciente primero

      const delVendedor = (await http.get(`${API}/pedidos?estado=creado`).set(como('vendedor')).expect(200)).body
        .data as Pedido[];
      const visto = delVendedor.find((p) => p.codigo === codigo)!;
      expect(visto.comision?.estado).toBe('pendiente');

      const deOtra = (await http.get(`${API}/pedidos?perPage=100`).set(como('otroVendedor')).expect(200)).body
        .data as Pedido[];
      expect(deOtra.map((p) => p.codigo)).not.toContain(codigo);
      await http.get(`${API}/pedidos/${codigo}`).set(como('otroVendedor')).expect(404);
      await http.get(`${API}/pedidos/${codigo}`).set(como('luz')).expect(404);
    });

    it('flujo completo: el vendedor acepta, confirma (descuenta stock y registra el pago) y entrega (confirma la comisión)', async () => {
      const { body } = await http.post(`${API}/pedidos`).set(como('carlos')).send(nuevoPedido()).expect(201);
      const pedido = body as Pedido;
      const antes = await stock(huevo.unidades[0].id);
      const ruta = `${API}/pedidos/${pedido.id}/estado`;

      // El comprador no puede aceptar su propio pedido; un vendedor ajeno tampoco lo ve.
      expect(errorDe(await http.patch(ruta).set(como('carlos')).send({ estado: 'aceptado' }).expect(409))).toBe(
        'TRANSICION_INVALIDA',
      );
      await http.patch(ruta).set(como('otroVendedor')).send({ estado: 'aceptado' }).expect(404);

      const aceptado = (await http.patch(ruta).set(como('vendedor')).send({ estado: 'aceptado' }).expect(200))
        .body as Pedido;
      expect(aceptado.estado).toBe('aceptado');

      const confirmado = (
        await http
          .patch(ruta)
          .set(como('vendedor'))
          .send({ estado: 'confirmado', referenciaPago: 'TRF-TEST-1' })
          .expect(200)
      ).body as Pedido;
      expect(confirmado.estado).toBe('confirmado');
      expect(await stock(huevo.unidades[0].id)).toBe(antes - 12);
      const pagos = (await http.get(`${API}/pedidos/${pedido.id}/pagos`).set(como('vendedor')).expect(200)).body as {
        estado: string;
        referencia: string;
        valor: number;
      }[];
      expect(pagos).toHaveLength(1);
      expect(pagos[0]).toMatchObject({ estado: 'confirmado', referencia: 'TRF-TEST-1', valor: pedido.total });

      const entregado = (await http.patch(ruta).set(como('vendedor')).send({ estado: 'entregado' }).expect(200))
        .body as Pedido;
      expect(entregado.estado).toBe('entregado');
      expect(entregado.comision).toMatchObject({ estado: 'confirmada', porcentaje: 3 });

      const eventos = (await http.get(`${API}/pedidos/${pedido.id}/eventos`).set(como('vendedor')).expect(200))
        .body as {
        estado: string;
        actorRol: string;
      }[];
      expect(eventos.map((e) => `${e.estado}:${e.actorRol}`)).toEqual([
        'creado:comprador',
        'aceptado:vendedor',
        'confirmado:vendedor',
        'entregado:vendedor',
      ]);

      // La comisión del pedido entró en la liquidación abierta de la tienda.
      const comisiones = (await http.get(`${API}/comisiones?perPage=100`).set(como('vendedor')).expect(200)).body
        .data as { pedidoCodigo: string; estado: string; liquidacionId?: string }[];
      const suya = comisiones.find((c) => c.pedidoCodigo === pedido.codigo)!;
      expect(suya).toMatchObject({ estado: 'confirmada' });
      expect(suya.liquidacionId).toEqual(expect.any(String));
    });

    it('un pedido cancelado por el comprador anula su comisión', async () => {
      const pedido = (await http.post(`${API}/pedidos`).set(como('luz')).send(nuevoPedido()).expect(201))
        .body as Pedido;
      const cancelado = (
        await http
          .patch(`${API}/pedidos/${pedido.id}/estado`)
          .set(como('luz'))
          .send({ estado: 'cancelado', nota: 'Ya no lo necesito' })
          .expect(200)
      ).body as Pedido;
      expect(cancelado.comision).toMatchObject({ estado: 'anulada', valor: 0 });
    });

    it('suma los renglones repetidos y aplica el precio por volumen a la cantidad total', async () => {
      const unidad = huevo.unidades[0].id;
      const pedido = (
        await http
          .post(`${API}/pedidos`)
          .set(como('carlos'))
          .send(
            nuevoPedido({
              items: [
                { productoId: huevo.id, unidadId: unidad, cantidad: 6 },
                { productoId: huevo.id, unidadId: unidad, cantidad: 4 },
              ],
            }),
          )
          .expect(201)
      ).body as Pedido;
      expect(pedido.items).toHaveLength(1);
      expect(pedido.items[0]).toMatchObject({ cantidad: 10, precioUnitario: 16_200 });
    });

    it('el consecutivo no deja huecos cuando un pedido falla', async () => {
      const antes = (await base.query<{ n: number }>(`SELECT count(*)::int AS n FROM pedidos`)).rows[0].n;
      await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send(nuevoPedido({ items: [{ productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 999_999 }] }))
        .expect(409);
      expect((await base.query<{ n: number }>(`SELECT count(*)::int AS n FROM pedidos`)).rows[0].n).toBe(antes);

      const ultimo = (
        await base.query<{ codigo: string }>(
          `SELECT codigo FROM pedidos WHERE codigo LIKE 'ZA-${ANIO}-%' ORDER BY codigo DESC LIMIT 1`,
        )
      ).rows[0].codigo;
      const siguiente = (await http.post(`${API}/pedidos`).set(como('carlos')).send(nuevoPedido()).expect(201))
        .body as Pedido;
      expect(Number(siguiente.codigo.split('-')[2])).toBe(Number(ultimo.split('-')[2]) + 1);
    });

    it('seis pedidos simultáneos reciben códigos distintos y consecutivos', async () => {
      const respuestas = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          http
            .post(`${API}/pedidos`)
            .set(como(i % 2 ? 'carlos' : 'luz'))
            .send(nuevoPedido())
            .expect(201),
        ),
      );
      const numeros = respuestas.map((r) => Number((r.body as Pedido).codigo.split('-')[2])).toSorted((a, b) => a - b);
      expect(new Set(numeros).size).toBe(6);
      expect(numeros.at(-1)! - numeros[0]).toBe(5);
    });

    it('SIN_STOCK cuando se pide más de lo que hay', async () => {
      const unidad = huevo.unidades[0];
      const res = await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send(nuevoPedido({ items: [{ productoId: huevo.id, unidadId: unidad.id, cantidad: 999_999 }] }))
        .expect(409);
      expect(res.body.codigo).toBe('SIN_STOCK');
      expect(res.body.mensaje).toMatch(/^Solo quedan \d+ cubeta x30 de Huevo AA\.$/);
    });

    it('SIN_COBERTURA cuando la tienda no entrega en el municipio', async () => {
      const productoDeEsaTienda = productos.find((p) => p.aliadoId === sinCobertura.id)!;
      const res = await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send(
          nuevoPedido({
            aliadoId: sinCobertura.id,
            items: [{ productoId: productoDeEsaTienda.id, unidadId: productoDeEsaTienda.unidades[0].id, cantidad: 1 }],
          }),
        )
        .expect(422);
      expect(res.body.codigo).toBe('SIN_COBERTURA');
      expect(res.body.mensaje).toMatch(/no entrega en ese municipio\.$/);
    });

    it('rechaza lo que no corresponde: dirección vacía, tienda pendiente o inexistente, producto de otra tienda', async () => {
      const dir = await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send(nuevoPedido({ direccionEntrega: '   ' }))
        .expect(400);
      expect(dir.body).toMatchObject({ codigo: 'DIRECCION_REQUERIDA', detalles: { direccionEntrega: 'Obligatorio' } });

      const pendiente = (await http.get(`${API}/aliados/campo-verde`).set(como('admin')).expect(200)).body as Aliado;
      expect(
        errorDe(
          await http
            .post(`${API}/pedidos`)
            .set(como('carlos'))
            .send(nuevoPedido({ aliadoId: pendiente.id }))
            .expect(404),
        ),
      ).toBe('ALIADO_NO_ENCONTRADO');
      expect(
        errorDe(
          await http
            .post(`${API}/pedidos`)
            .set(como('carlos'))
            .send(nuevoPedido({ aliadoId: '00000000-0000-4000-8000-000000000000' }))
            .expect(404),
        ),
      ).toBe('ALIADO_NO_ENCONTRADO');

      const deOtro = await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send(nuevoPedido({ items: [{ productoId: ajeno.id, unidadId: ajeno.unidades[0].id, cantidad: 1 }] }))
        .expect(404);
      expect(deOtro.body.codigo).toBe('PRODUCTO_NO_ENCONTRADO');

      // La unidad no es del producto indicado.
      const cruzado = await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send(nuevoPedido({ items: [{ productoId: concentrado.id, unidadId: huevo.unidades[0].id, cantidad: 1 }] }))
        .expect(404);
      expect(cruzado.body.codigo).toBe('PRODUCTO_NO_ENCONTRADO');

      expect(
        errorDe(
          await http
            .post(`${API}/pedidos`)
            .set(como('carlos'))
            .send(nuevoPedido({ municipioEntregaId: '00000000-0000-4000-8000-000000000000' }))
            .expect(404),
        ),
      ).toBe('MUNICIPIO_NO_ENCONTRADO');
    });

    it('valida el cuerpo con mensajes en español', async () => {
      const res = await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send({ items: [{ productoId: 'x', unidadId: huevo.unidades[0].id, cantidad: 0 }], metodoPago: 'bitcoin' })
        .expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(res.body.detalles).toMatchObject({
        aliadoId: expect.any(String),
        municipioEntregaId: expect.any(String),
        direccionEntrega: expect.any(String),
        metodoPago: 'Método de pago no permitido',
        'items.0.productoId': expect.any(String),
        'items.0.cantidad': 'Debe ser 1 o mayor',
      });
      const vacio = await http
        .post(`${API}/pedidos`)
        .set(como('carlos'))
        .send(nuevoPedido({ items: [] }))
        .expect(400);
      expect(vacio.body.detalles).toHaveProperty('items', 'Agrega al menos un producto');
    });

    it('solo el comprador puede crear pedidos', async () => {
      for (const quien of ['vendedor', 'admin', 'profesional'])
        expect(errorDe(await http.post(`${API}/pedidos`).set(como(quien)).send(nuevoPedido()).expect(403))).toBe(
          'SIN_PERMISO',
        );
      await http.post(`${API}/pedidos`).send(nuevoPedido()).expect(401);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe('GET /pedidos (ajustes)', () => {
    it('acepta perPage hasta 500 y rechaza más', async () => {
      const res = await http.get(`${API}/pedidos?perPage=500`).set(como('admin')).expect(200);
      expect(res.body.meta.perPage).toBe(500);
      expect(res.body.data.length).toBeGreaterThan(10);
      const mal = await http.get(`${API}/pedidos?perPage=501`).set(como('admin')).expect(400);
      expect(mal.body.detalles).toMatchObject({ perPage: 'Máximo 500 por página' });
      // El resto de listados mantiene su tope de 100.
      await http.get(`${API}/productos?perPage=101`).expect(400);
    });

    it('acepta una lista de estados separada por comas', async () => {
      const res = await http.get(`${API}/pedidos?estado=creado,aceptado&perPage=500`).set(como('admin')).expect(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      const estados = new Set((res.body.data as Pedido[]).map((p) => p.estado));
      expect([...estados].toSorted()).toEqual(['aceptado', 'creado']);
      await http.get(`${API}/pedidos?estado=creado,inventado`).set(como('admin')).expect(400);
    });

    it('aliadoId filtra solo para el administrador', async () => {
      const delAdmin = (
        await http.get(`${API}/pedidos?aliadoId=${sanIsidro.id}&perPage=500`).set(como('admin')).expect(200)
      ).body.data as Pedido[];
      expect(delAdmin.length).toBeGreaterThan(0);
      for (const p of delAdmin) expect(p.aliadoId).toBe(sanIsidro.id);

      // Un vendedor no puede ver otra tienda cambiando el parámetro.
      const otra = (
        await http.get(`${API}/pedidos?aliadoId=${sanIsidro.id}&perPage=500`).set(como('otroVendedor')).expect(200)
      ).body.data as Pedido[];
      for (const p of otra) expect(p.aliadoId).not.toBe(sanIsidro.id);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe('cotizaciones', () => {
    let creada: Cotizacion;

    it('POST crea la cotización y su pedido «Creado» (origen cotizacion, pago por acuerdo)', async () => {
      const res = await http
        .post(`${API}/cotizaciones`)
        .set(como('carlos'))
        .send({
          aliadoId: sanIsidro.id,
          municipioEntregaId: rionegro.id,
          notas: ' Entrega la primera semana de diciembre ',
          items: [
            { productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 50 },
            { productoId: concentrado.id, unidadId: concentrado.unidades[0].id, cantidad: 2 },
          ],
        })
        .expect(201);
      creada = res.body as Cotizacion;

      expect(creada.codigo).toBe(codigoCotizacion(1));
      expect(creada).toMatchObject({
        estado: 'enviada',
        transporteEstimado: 8000,
        notas: 'Entrega la primera semana de diciembre',
      });
      expect(creada.items).toHaveLength(2);
      expect(creada.items[0]).not.toHaveProperty('id');
      // 50 cubetas → tramo de 50 (15.800).
      expect(creada.items[0]).toMatchObject({ cantidad: 50, precioUnitario: 15_800, subtotal: 790_000 });
      expect(creada.totalEstimado).toBe(creada.subtotal + 8000);
      const dias = (Date.parse(creada.vigenteHasta) - Date.parse(creada.creadoEn)) / 86_400_000;
      expect(dias).toBeCloseTo(7, 1);

      const pedido = (await http.get(`${API}/pedidos/${creada.pedidoId}`).set(como('carlos')).expect(200))
        .body as Pedido;
      expect(pedido).toMatchObject({
        origen: 'cotizacion',
        estado: 'creado',
        metodoPago: 'acuerdo',
        direccionEntrega: '',
        subtotal: creada.subtotal,
        total: creada.totalEstimado,
      });
      // Comisión de la operación «cotizacion» (3,5 %): gana a la global.
      expect(pedido.comision).toMatchObject({ porcentaje: 3.5, estado: 'pendiente' });
      const eventos = (await http.get(`${API}/pedidos/${pedido.id}/eventos`).set(como('carlos'))).body as {
        nota?: string;
      }[];
      expect(eventos).toHaveLength(1);
      expect(eventos[0].nota).toBe('Cotización enviada.');
    });

    it('GET /cotizaciones: cada rol ve lo suyo', async () => {
      const ids = async (quien: string) =>
        ((await http.get(`${API}/cotizaciones`).set(como(quien)).expect(200)).body as Cotizacion[]).map(
          (c) => c.codigo,
        );
      expect(await ids('carlos')).toEqual([creada.codigo]);
      expect(await ids('jhon')).toEqual(['CT-2026-0006']); // la de la siembra
      expect(await ids('vendedor')).toEqual([creada.codigo]); // Avícola San Isidro
      expect(await ids('otroVendedor')).toEqual(['CT-2026-0006']); // la de Río Bravo
      expect((await ids('admin')).toSorted()).toEqual(['CT-2026-0006', creada.codigo].toSorted());
      expect(await ids('luz')).toEqual([]);
      await http.get(`${API}/cotizaciones`).set(como('profesional')).expect(403);
      await http.get(`${API}/cotizaciones`).expect(401);
    });

    it('GET /cotizaciones/:id por UUID o código; una ajena es «no encontrada»', async () => {
      const porCodigo = (await http.get(`${API}/cotizaciones/${creada.codigo}`).set(como('vendedor')).expect(200)).body;
      const porId = (await http.get(`${API}/cotizaciones/${creada.id}`).set(como('carlos')).expect(200)).body;
      expect(porCodigo).toEqual(porId);
      expect(porId.pedidoId).toBe(creada.pedidoId);
      for (const quien of ['luz', 'otroVendedor']) {
        const res = await http.get(`${API}/cotizaciones/${creada.codigo}`).set(como(quien)).expect(404);
        expect(res.body).toEqual({ codigo: 'COTIZACION_NO_ENCONTRADA', mensaje: 'No encontramos esa cotización.' });
      }
      await http.get(`${API}/cotizaciones/CT-${ANIO}-9999`).set(como('admin')).expect(404);
      await http.get(`${API}/cotizaciones/${creada.codigo}`).set(como('admin')).expect(200);
    });

    it('si falla una regla no queda ni cotización ni pedido (transacción)', async () => {
      const contar = async () =>
        (
          await base.query<{ p: number; c: number }>(
            `SELECT (SELECT count(*)::int FROM pedidos) AS p, (SELECT count(*)::int FROM cotizaciones) AS c`,
          )
        ).rows[0];
      const antes = await contar();

      const sinStock = await http
        .post(`${API}/cotizaciones`)
        .set(como('carlos'))
        .send({
          aliadoId: sanIsidro.id,
          municipioEntregaId: rionegro.id,
          items: [{ productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 999_999 }],
        })
        .expect(409);
      expect(sinStock.body.codigo).toBe('SIN_STOCK');

      const productoSinCobertura = productos.find((p) => p.aliadoId === sinCobertura.id)!;
      const sinCob = await http
        .post(`${API}/cotizaciones`)
        .set(como('carlos'))
        .send({
          aliadoId: sinCobertura.id,
          municipioEntregaId: rionegro.id,
          items: [{ productoId: productoSinCobertura.id, unidadId: productoSinCobertura.unidades[0].id, cantidad: 1 }],
        })
        .expect(422);
      expect(sinCob.body.codigo).toBe('SIN_COBERTURA');

      expect(await contar()).toEqual(antes);
      // el siguiente código no salta números
      const otra = (
        await http
          .post(`${API}/cotizaciones`)
          .set(como('luz'))
          .send({
            aliadoId: sanIsidro.id,
            municipioEntregaId: rionegro.id,
            items: [{ productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 1 }],
          })
          .expect(201)
      ).body as Cotizacion;
      expect(otra.codigo).toBe(codigoCotizacion(2));
    });

    it('solo el comprador solicita cotizaciones y el cuerpo se valida', async () => {
      const cuerpo = {
        aliadoId: sanIsidro.id,
        municipioEntregaId: rionegro.id,
        items: [{ productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 1 }],
      };
      for (const quien of ['vendedor', 'admin'])
        await http.post(`${API}/cotizaciones`).set(como(quien)).send(cuerpo).expect(403);
      const res = await http.post(`${API}/cotizaciones`).set(como('carlos')).send({ items: [] }).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(res.body.detalles).toHaveProperty('aliadoId');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe('favoritos', () => {
    it('PUT alterna el favorito y GET lo refleja', async () => {
      const antes = (await http.get(`${API}/favoritos`).set(como('jhon')).expect(200)).body as string[];
      const deLuz = (await http.get(`${API}/favoritos`).set(como('luz')).expect(200)).body as string[];
      const producto = productos.find((p) => !antes.includes(p.id) && !deLuz.includes(p.id))!;

      expect((await http.put(`${API}/favoritos/${producto.id}`).set(como('jhon')).expect(200)).body).toEqual({
        favorito: true,
      });
      expect((await http.get(`${API}/favoritos`).set(como('jhon')).expect(200)).body).toContain(producto.id);
      // es por usuario
      expect((await http.get(`${API}/favoritos`).set(como('luz')).expect(200)).body).not.toContain(producto.id);

      expect((await http.put(`${API}/favoritos/${producto.id}`).set(como('jhon')).expect(200)).body).toEqual({
        favorito: false,
      });
      expect((await http.get(`${API}/favoritos`).set(como('jhon')).expect(200)).body).toEqual(antes);
    });

    it('valida el producto y el rol', async () => {
      const inexistente = await http
        .put(`${API}/favoritos/00000000-0000-4000-8000-000000000000`)
        .set(como('jhon'))
        .expect(404);
      expect(inexistente.body.codigo).toBe('PRODUCTO_NO_ENCONTRADO');
      await http.put(`${API}/favoritos/no-es-uuid`).set(como('jhon')).expect(400);
      await http.get(`${API}/favoritos`).set(como('vendedor')).expect(403);
      await http.put(`${API}/favoritos/${huevo.id}`).set(como('admin')).expect(403);
      await http.get(`${API}/favoritos`).expect(401);
    });

    it('GET /productos?ids= devuelve solo esos productos (con los favoritos)', async () => {
      const [a, b] = [huevo, concentrado];
      const res = await http.get(`${API}/productos?ids=${a.id},${b.id}&perPage=100`).expect(200);
      expect((res.body.data as Producto[]).map((p) => p.id).toSorted()).toEqual([a.id, b.id].toSorted());
      expect(res.body.meta.total).toBe(2);

      const vacio = await http.get(`${API}/productos?ids=`).expect(200);
      expect(vacio.body.meta.total).toBe(0);
      const mal = await http.get(`${API}/productos?ids=${a.id},no-es-uuid`).expect(400);
      expect(mal.body.detalles).toHaveProperty('ids');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe('listas recurrentes', () => {
    const items = () => [
      { productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 10 },
      { productoId: concentrado.id, unidadId: concentrado.unidades[0].id, cantidad: 3 },
    ];

    it('crear, listar, actualizar con PUT y eliminar', async () => {
      const antes = (await http.get(`${API}/listas-recurrentes`).set(como('luz')).expect(200)).body as { id: string }[];

      const creada = (
        await http
          .post(`${API}/listas-recurrentes`)
          .set(como('luz'))
          .send({ nombre: '  Pedido de prueba ', items: items() })
          .expect(201)
      ).body as { id: string; nombre: string; items: unknown[] };
      expect(creada).toEqual({ id: expect.any(String), nombre: 'Pedido de prueba', items: items() });

      const listadas = (await http.get(`${API}/listas-recurrentes`).set(como('luz')).expect(200)).body as typeof antes;
      expect(listadas.map((l) => l.id)).toEqual([...antes.map((l) => l.id), creada.id]);
      // es por usuario
      expect(
        ((await http.get(`${API}/listas-recurrentes`).set(como('carlos'))).body as typeof antes).map((l) => l.id),
      ).not.toContain(creada.id);

      const nuevosItems = [{ productoId: huevo.id, unidadId: huevo.unidades[0].id, cantidad: 25 }];
      const actualizada = (
        await http
          .put(`${API}/listas-recurrentes/${creada.id}`)
          .set(como('luz'))
          .send({ nombre: 'Solo huevo', items: nuevosItems })
          .expect(200)
      ).body;
      expect(actualizada).toEqual({ id: creada.id, nombre: 'Solo huevo', items: nuevosItems });
      expect((await http.get(`${API}/listas-recurrentes`).set(como('luz'))).body as typeof antes).toHaveLength(
        antes.length + 1,
      );

      await http.delete(`${API}/listas-recurrentes/${creada.id}`).set(como('luz')).expect(204);
      expect(
        ((await http.get(`${API}/listas-recurrentes`).set(como('luz'))).body as typeof antes).map((l) => l.id),
      ).toEqual(antes.map((l) => l.id));
      // idempotente
      await http.delete(`${API}/listas-recurrentes/${creada.id}`).set(como('luz')).expect(204);
    });

    it('una lista ajena no se puede editar ni borrar', async () => {
      const lista = (
        await http
          .post(`${API}/listas-recurrentes`)
          .set(como('luz'))
          .send({ nombre: 'Privada', items: items() })
          .expect(201)
      ).body as { id: string };
      const put = await http
        .put(`${API}/listas-recurrentes/${lista.id}`)
        .set(como('carlos'))
        .send({ nombre: 'Robada', items: items() })
        .expect(404);
      expect(put.body.codigo).toBe('LISTA_NO_ENCONTRADA');
      await http.delete(`${API}/listas-recurrentes/${lista.id}`).set(como('carlos')).expect(204);
      const todas = (await http.get(`${API}/listas-recurrentes`).set(como('luz'))).body as {
        id: string;
        nombre: string;
      }[];
      expect(todas.find((l) => l.id === lista.id)?.nombre).toBe('Privada');
      await http
        .put(`${API}/listas-recurrentes/00000000-0000-4000-8000-000000000000`)
        .set(como('luz'))
        .send({ nombre: 'X', items: items() })
        .expect(404);
    });

    it('valida nombre, renglones y rol', async () => {
      const sinNombre = await http
        .post(`${API}/listas-recurrentes`)
        .set(como('luz'))
        .send({ nombre: '   ', items: items() })
        .expect(400);
      expect(sinNombre.body).toMatchObject({ codigo: 'NOMBRE_REQUERIDO', detalles: { nombre: 'Obligatorio' } });

      const vacia = await http
        .post(`${API}/listas-recurrentes`)
        .set(como('luz'))
        .send({ nombre: 'X', items: [] })
        .expect(400);
      expect(vacia.body.detalles).toHaveProperty('items');

      const inexistente = await http
        .post(`${API}/listas-recurrentes`)
        .set(como('luz'))
        .send({ nombre: 'X', items: [{ productoId: concentrado.id, unidadId: huevo.unidades[0].id, cantidad: 1 }] })
        .expect(404);
      expect(inexistente.body.codigo).toBe('PRODUCTO_NO_ENCONTRADO');

      await http
        .post(`${API}/listas-recurrentes`)
        .set(como('vendedor'))
        .send({ nombre: 'X', items: items() })
        .expect(403);
      await http.get(`${API}/listas-recurrentes`).set(como('admin')).expect(403);
    });

    it('un producto repetido se guarda en un solo renglón', async () => {
      const unidad = huevo.unidades[0].id;
      const lista = (
        await http
          .post(`${API}/listas-recurrentes`)
          .set(como('luz'))
          .send({
            nombre: 'Repetidos',
            items: [
              { productoId: huevo.id, unidadId: unidad, cantidad: 2 },
              { productoId: huevo.id, unidadId: unidad, cantidad: 3 },
            ],
          })
          .expect(201)
      ).body as { items: { cantidad: number }[] };
      expect(lista.items).toEqual([{ productoId: huevo.id, unidadId: unidad, cantidad: 5 }]);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe('PATCH /auth/me', () => {
    it('actualiza nombre, teléfono, finca y municipio y devuelve el usuario sin datos sensibles', async () => {
      const res = await http
        .patch(`${API}/auth/me`)
        .set(como('jhon'))
        .send({
          nombre: '  Jhon Fredy Ortiz R. ',
          telefono: ' +57 311 000 0000 ',
          finca: ' Finca La Nueva ',
          municipioId: bucaramanga.id,
        })
        .expect(200);
      expect(res.body).toMatchObject({
        email: 'jhon@demo.zuagroo.test',
        nombre: 'Jhon Fredy Ortiz R.',
        telefono: '+57 311 000 0000',
        finca: 'Finca La Nueva',
        municipioId: bucaramanga.id,
        roles: ['comprador'],
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
      expect((await http.get(`${API}/auth/me`).set(como('jhon')).expect(200)).body).toEqual(res.body);
    });

    it('lo que no se envía no cambia; finca vacía la quita; un cuerpo vacío no rompe nada', async () => {
      const antes = (await http.get(`${API}/auth/me`).set(como('luz')).expect(200)).body;
      const vacio = await http.patch(`${API}/auth/me`).set(como('luz')).send({}).expect(200);
      expect(vacio.body).toEqual(antes);

      const soloTelefono = await http
        .patch(`${API}/auth/me`)
        .set(como('luz'))
        .send({ telefono: '300 111 2222' })
        .expect(200);
      expect(soloTelefono.body).toMatchObject({
        nombre: antes.nombre,
        finca: antes.finca,
        municipioId: antes.municipioId,
        telefono: '300 111 2222',
      });

      const sinFinca = await http.patch(`${API}/auth/me`).set(como('luz')).send({ finca: '   ' }).expect(200);
      expect(sinFinca.body).not.toHaveProperty('finca');
    });

    it('NOMBRE_INVALIDO con menos de 3 caracteres y MUNICIPIO_INVALIDO si no existe; sin cambios parciales', async () => {
      const antes = (await http.get(`${API}/auth/me`).set(como('carlos')).expect(200)).body;
      const corto = await http
        .patch(`${API}/auth/me`)
        .set(como('carlos'))
        .send({ nombre: ' Al ', telefono: '999' })
        .expect(400);
      expect(corto.body).toMatchObject({ codigo: 'NOMBRE_INVALIDO', detalles: { nombre: 'Mínimo 3 letras' } });
      const muni = await http
        .patch(`${API}/auth/me`)
        .set(como('carlos'))
        .send({ nombre: 'Carlos Muñoz', municipioId: '00000000-0000-4000-8000-000000000000' })
        .expect(400);
      expect(muni.body.codigo).toBe('MUNICIPIO_INVALIDO');
      expect((await http.get(`${API}/auth/me`).set(como('carlos'))).body).toEqual(antes);
    });

    it('valida tipos, ignora campos que no se pueden editar y exige sesión', async () => {
      const res = await http
        .patch(`${API}/auth/me`)
        .set(como('carlos'))
        .send({ nombre: 123, municipioId: 'x' })
        .expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(res.body.detalles).toHaveProperty('nombre');
      expect(res.body.detalles).toHaveProperty('municipioId');

      const antes = (await http.get(`${API}/auth/me`).set(como('carlos'))).body;
      const intento = await http
        .patch(`${API}/auth/me`)
        .set(como('carlos'))
        .send({ email: 'otro@correo.test', roles: ['admin'], activo: false, nombre: null })
        .expect(200);
      expect(intento.body).toEqual(antes);
      await http.patch(`${API}/auth/me`).send({ nombre: 'Sin sesión' }).expect(401);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  describe('productos', () => {
    it('GET /productos/:slug?municipio= añade distancia, cobertura y costo de envío; sin municipio no', async () => {
      const con = (await http.get(`${API}/productos/${huevo.slug}?municipio=${bucaramanga.id}`).expect(200))
        .body as Producto;
      expect(con.cubreMunicipio).toBe(true);
      expect(con.costoEnvioEstimado).toBe(85_000);
      expect(con.distanciaKm).toBeGreaterThan(200);

      const aqui = (await http.get(`${API}/productos/${huevo.id}?municipio=${rionegro.id}`).expect(200))
        .body as Producto;
      expect(aqui).toMatchObject({ cubreMunicipio: true, costoEnvioEstimado: 8000 });

      const lejos = (
        await http
          .get(`${API}/productos/${huevo.slug}?municipio=${(await municipioSinCobertura(sanIsidro)).id}`)
          .expect(200)
      ).body as Producto;
      expect(lejos.cubreMunicipio).toBe(false);
      expect(lejos).not.toHaveProperty('costoEnvioEstimado');
      expect(lejos.distanciaKm).toEqual(expect.any(Number));

      const sin = (await http.get(`${API}/productos/${huevo.slug}`).expect(200)).body;
      expect(sin).not.toHaveProperty('cubreMunicipio');
      expect(sin).not.toHaveProperty('distanciaKm');
      await http.get(`${API}/productos/${huevo.slug}?municipio=no-es-uuid`).expect(400);
    });

    it('GET /productos/:idOSlug/relacionados: misma categoría, otro grupo, destacados primero', async () => {
      const res = await http.get(`${API}/productos/${huevo.slug}/relacionados`).expect(200);
      const relacionados = res.body as Producto[];
      expect(relacionados.length).toBeGreaterThan(0);
      expect(relacionados.length).toBeLessThanOrEqual(4);
      for (const r of relacionados) {
        expect(r.categoriaId).toBe(huevo.categoriaId);
        expect(r.grupoComparacion).not.toBe(huevo.grupoComparacion);
        expect(r.id).not.toBe(huevo.id);
        expect(r.unidades.length).toBeGreaterThan(0);
      }
      // los destacados van antes que los que no lo son
      const marcas = relacionados.map((r) => r.destacado);
      expect(marcas).toEqual(marcas.toSorted((a, b) => Number(b) - Number(a)));

      const dos = (await http.get(`${API}/productos/${huevo.id}/relacionados?limite=2`).expect(200)).body as Producto[];
      expect(dos).toHaveLength(Math.min(2, relacionados.length));
      expect(dos.map((p) => p.id)).toEqual(relacionados.slice(0, dos.length).map((p) => p.id));
    });

    it('relacionados valida el límite y el producto', async () => {
      await http.get(`${API}/productos/${huevo.slug}/relacionados?limite=0`).expect(400);
      await http.get(`${API}/productos/${huevo.slug}/relacionados?limite=21`).expect(400);
      const res = await http.get(`${API}/productos/no-existe/relacionados`).expect(404);
      expect(res.body.codigo).toBe('PRODUCTO_NO_ENCONTRADO');
    });
  });

  /** Un municipio al que la tienda NO entrega. */
  async function municipioSinCobertura(aliado: Aliado): Promise<Municipio> {
    const municipios = (await http.get(`${API}/municipios`)).body as Municipio[];
    return municipios.find((m) => !aliado.cobertura.some((c) => c.municipioId === m.id))!;
  }
});
