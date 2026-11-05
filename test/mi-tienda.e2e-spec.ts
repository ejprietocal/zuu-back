/**
 * Pruebas e2e de «mi tienda» (panel del aliado vendedor). Crean, editan, desactivan y eliminan productos, mueven el
 * inventario y cambian el perfil, así que corren contra una BASE DESECHABLE (ver `helpers/base-desechable.ts`): se crea
 * y se siembra al empezar y se elimina al terminar; los datos de desarrollo no se tocan.
 *
 * La fecha "de hoy" se congela en el 4 de noviembre de 2026 (10:00 en Colombia) para que los periodos del resumen
 * (7 días, 30 días, mes) sean los mismos que cuando se sembraron los datos de demostración.
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';

const base = await crearBaseDesechable('mitienda');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de mi-tienda.\n');
}

const HOY = new Date('2026-11-04T15:00:00Z'); // 10:00 del 4 de noviembre en Colombia

interface UnidadApi {
  id: string;
  nombre: string;
  abreviatura: string;
  precio: number;
  esPrincipal: boolean;
  preciosVolumen: { id: string; cantidadMinima: number; precio: number }[];
  inventario: { cantidad: number; umbralBajo: number; actualizadoEn: string };
}
interface ProductoApi {
  id: string;
  slug: string;
  aliadoId: string;
  categoriaId: string;
  grupoComparacion: string;
  nombre: string;
  marca: string;
  descripcion: string;
  activo: boolean;
  actualizadoEn: string;
  unidades: UnidadApi[];
}
interface UnidadPayload {
  id?: string;
  nombre: string;
  abreviatura: string;
  precio: number;
  esPrincipal: boolean;
  preciosVolumen: { cantidadMinima: number; precio: number }[];
  cantidad: number;
  umbralBajo: number;
}
interface ProductoPayload {
  nombre: string;
  categoriaId: string;
  marca: string;
  descripcion: string;
  grupoComparacion: string;
  activo: boolean;
  unidades: UnidadPayload[];
}

describe.skipIf(!base)('Mi tienda (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const ids: Record<string, string> = {};

  const sql = async <T>(texto: string, parametros: unknown[] = []): Promise<T[]> =>
    (await base!.pool.query(texto, parametros)).rows as T[];

  const nuevoProducto = (categoriaId: string): ProductoPayload => ({
    nombre: 'Huevo AA Premium',
    categoriaId,
    marca: 'San Isidro',
    descripcion: 'Seleccionado y empacado en cubeta.',
    grupoComparacion: '',
    activo: true,
    unidades: [
      {
        nombre: 'Cubeta x30',
        abreviatura: 'Cubeta',
        precio: 16_500,
        esPrincipal: true,
        cantidad: 120,
        umbralBajo: 20,
        preciosVolumen: [
          { cantidadMinima: 50, precio: 15_800 },
          { cantidadMinima: 10, precio: 16_200 },
        ],
      },
      {
        nombre: 'Panal x12',
        abreviatura: 'panal',
        precio: 7_000,
        esPrincipal: false,
        cantidad: 0,
        umbralBajo: 5,
        preciosVolumen: [],
      },
    ],
  });

  /** Payload de edición a partir de un producto ya guardado (conserva los ids de sus unidades). */
  const comoPayload = (p: ProductoApi): ProductoPayload => ({
    nombre: p.nombre,
    categoriaId: p.categoriaId,
    marca: p.marca,
    descripcion: p.descripcion,
    grupoComparacion: p.grupoComparacion,
    activo: p.activo,
    unidades: p.unidades.map((u) => ({
      id: u.id,
      nombre: u.nombre,
      abreviatura: u.abreviatura,
      precio: u.precio,
      esPrincipal: u.esPrincipal,
      cantidad: u.inventario.cantidad,
      umbralBajo: u.inventario.umbralBajo,
      preciosVolumen: u.preciosVolumen.map((t) => ({ cantidadMinima: t.cantidadMinima, precio: t.precio })),
    })),
  });

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(HOY);
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());

    tokens.ricardo = await iniciarSesion(app, 'ricardo@san-isidro.demo.zuagroo.test');
    tokens.sandra = await iniciarSesion(app, 'sandra@rio-bravo.demo.zuagroo.test');
    tokens.oscar = await iniciarSesion(app, 'oscar@maquiagro.demo.zuagroo.test');
    tokens.nubia = await iniciarSesion(app, 'nubia@campo-verde.demo.zuagroo.test');
    tokens.comprador = await iniciarSesion(app, 'carlos@demo.zuagroo.test');
    tokens.admin = await iniciarSesion(app, 'admin@demo.zuagroo.test');

    ids.avicultura = (await sql<{ id: string }>(`SELECT id FROM categorias WHERE slug = 'avicultura'`))[0].id;
    ids.agricultura = (await sql<{ id: string }>(`SELECT id FROM categorias WHERE slug = 'agricultura'`))[0].id;
    ids.sanIsidro = (await sql<{ id: string }>(`SELECT id FROM aliados WHERE slug = 'san-isidro'`))[0].id;
    ids.rioBravo = (await sql<{ id: string }>(`SELECT id FROM aliados WHERE slug = 'rio-bravo'`))[0].id;
    ids.rionegro = (await sql<{ id: string }>(`SELECT id FROM municipios WHERE nombre = 'Rionegro'`))[0].id;
    ids.bucaramanga = (await sql<{ id: string }>(`SELECT id FROM municipios WHERE nombre = 'Bucaramanga'`))[0].id;
  });

  afterAll(async () => {
    vi.useRealTimers();
    await app?.close();
    await base?.destruir();
  });

  // ───────────────────────── permisos ─────────────────────────

  describe('permisos', () => {
    const rutas: [string, string][] = [
      ['get', '/mi-tienda/resumen'],
      ['get', '/mi-tienda/productos'],
      ['get', '/mi-tienda/productos/algo'],
      ['post', '/mi-tienda/productos'],
      ['put', '/mi-tienda/productos/algo'],
      ['patch', '/mi-tienda/productos/algo'],
      ['delete', '/mi-tienda/productos/algo'],
      ['get', '/mi-tienda/inventario'],
      ['patch', '/mi-tienda/inventario/algo'],
      ['get', '/mi-tienda/perfil'],
      ['put', '/mi-tienda/perfil'],
    ];

    it.each(rutas)('%s %s sin token responde NO_AUTENTICADO (401)', async (metodo, ruta) => {
      const res = await (http as unknown as Record<string, (r: string) => request.Test>)
        [metodo](`${API}${ruta}`)
        .expect(401);
      expect(res.body).toEqual({ codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' });
    });

    it.each(rutas)('%s %s con un comprador o un administrador responde SIN_PERMISO (403)', async (metodo, ruta) => {
      const llamar = (quien: string) =>
        (http as unknown as Record<string, (r: string) => request.Test>)
          [metodo](`${API}${ruta}`)
          .set(conToken(quien))
          .send({});
      for (const quien of ['comprador', 'admin']) {
        const res = await llamar(quien).expect(403);
        expect(res.body.codigo).toBe('SIN_PERMISO');
      }
    });

    it('un vendedor sin tienda vinculada también recibe SIN_PERMISO', async () => {
      await sql(
        `INSERT INTO usuarios (nombre, email, telefono, password_hash, municipio_id)
         SELECT 'Sin Tienda', 'sin-tienda@demo.zuagroo.test', '+57 300 000 0000', password_hash, municipio_id
           FROM usuarios WHERE email = 'ricardo@san-isidro.demo.zuagroo.test'`,
      );
      await sql(
        `INSERT INTO usuarios_roles (usuario_id, rol_id)
         SELECT u.id, r.id FROM usuarios u, roles r WHERE u.email = 'sin-tienda@demo.zuagroo.test' AND r.codigo = 'vendedor'`,
      );
      const token = await iniciarSesion(app, 'sin-tienda@demo.zuagroo.test');
      const res = await http
        .get(`${API}/mi-tienda/resumen`)
        .set({ Authorization: `Bearer ${token}` })
        .expect(403);
      expect(res.body).toEqual({ codigo: 'SIN_PERMISO', mensaje: 'Esta sección es solo para aliados vendedores.' });
    });
  });

  // ───────────────────────── resumen ─────────────────────────

  describe('resumen del panel', () => {
    type Resumen = {
      periodo: string;
      desde: string;
      hasta: string;
      tienda: { slug: string; estado: string; verificado: boolean };
      ventas: { total: number; pedidos: number; anterior: number; porEntregar: number };
      pedidosRecibidos: number;
      pedidosPorAceptar: number;
      inventario: { agotados: number; bajos: number };
      comisiones: { pendiente: number; porLiquidar: number; pagada: number };
      visitas: { periodo: number; total: number };
      ventasPorDia: { fecha: string; ventas: number; pedidos: number; ejemplo?: boolean }[];
      atencion: { pedidos: { codigo: string; items: unknown[] }[]; inventario: { estado: string; cantidad: number }[] };
      catalogo: { productos: number; activos: number };
      coberturaMunicipios: number;
    };
    const resumen = async (quien: string, periodo?: string): Promise<Resumen> =>
      (
        await http
          .get(`${API}/mi-tienda/resumen${periodo ? `?periodo=${periodo}` : ''}`)
          .set(conToken(quien))
          .expect(200)
      ).body;

    it('30 días: ZA-2026-0002 es la venta del vendedor, por día de entrega y solo subtotal (sin transporte)', async () => {
      const r = await resumen('ricardo', '30d');
      expect(r).toMatchObject({ periodo: '30d', desde: '2026-10-06', hasta: '2026-11-04' });
      expect(r.tienda).toMatchObject({ slug: 'san-isidro', estado: 'aprobado', verificado: true });
      // ZA-2026-0002 entregado el 11 de octubre: $2.000.000 de productos (el pedido total es $2.008.000 con el envío).
      expect(r.ventas).toEqual({ total: 2_000_000, pedidos: 1, anterior: 0, porEntregar: 0 });
      expect(r.ventasPorDia).toHaveLength(30);
      expect(r.ventasPorDia.filter((d) => d.ventas > 0)).toEqual([
        { fecha: '2026-10-11', ventas: 2_000_000, pedidos: 1 },
      ]);
      expect(r.ventasPorDia[0].fecha).toBe('2026-10-06');
      expect(r.ventasPorDia.at(-1)?.fecha).toBe('2026-11-04');
      // solo datos reales: ningún punto de ejemplo
      expect(r.ventasPorDia.some((d) => 'ejemplo' in d)).toBe(false);
    });

    it('la serie diaria suma exactamente el total del periodo', async () => {
      for (const periodo of ['7d', '30d', 'mes']) {
        const r = await resumen('ricardo', periodo);
        expect(r.ventasPorDia.reduce((s, d) => s + d.ventas, 0)).toBe(r.ventas.total);
        expect(r.ventasPorDia.reduce((s, d) => s + d.pedidos, 0)).toBe(r.ventas.pedidos);
      }
    });

    it('7 días y el mes en curso (desde el día 1) no incluyen la venta del 11 de octubre', async () => {
      const siete = await resumen('ricardo', '7d');
      expect(siete).toMatchObject({ desde: '2026-10-29', hasta: '2026-11-04' });
      expect(siete.ventasPorDia).toHaveLength(7);
      expect(siete.ventas).toMatchObject({ total: 0, pedidos: 0 });

      const mes = await resumen('ricardo', 'mes');
      expect(mes).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-04' });
      expect(mes.ventasPorDia).toHaveLength(4);
      expect(mes.ventas.total).toBe(0);
      // el periodo anterior de «mes» (28–31 de octubre) tampoco la incluye
      expect(mes.ventas.anterior).toBe(0);
    });

    it('sin `periodo` usa 30 días y un periodo desconocido es un error de validación', async () => {
      expect((await resumen('ricardo')).periodo).toBe('30d');
      const res = await http.get(`${API}/mi-tienda/resumen?periodo=1a`).set(conToken('ricardo')).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(res.body.detalles).toHaveProperty('periodo');
    });

    it('comisiones, pedidos recibidos, catálogo y cobertura son los de SU tienda', async () => {
      const r = await resumen('ricardo', '30d');
      // ZA-2026-0002 (confirmada $60.000) + ZA-2026-0009 (ajustada $25.920) esperan liquidación
      expect(r.comisiones).toEqual({ pendiente: 0, porLiquidar: 85_920, pagada: 0 });
      expect(r.pedidosRecibidos).toBe(1); // ZA-2026-0002 se creó el 8 de octubre; ZA-2026-0009 el 2 (fuera del periodo)
      expect(r.pedidosPorAceptar).toBe(0);
      expect(r.catalogo).toEqual({ productos: 5, activos: 5 });
      expect(r.coberturaMunicipios).toBe(4);
      expect(r.visitas.total).toBe(1840);
      expect(r.visitas.periodo).toBeGreaterThan(0);
    });

    it('cada vendedor ve solo lo suyo: pedidos por aceptar, por entregar y comisiones pendientes', async () => {
      const sandra = await resumen('sandra', '30d'); // Río Bravo: ZA-2026-0006 recién creado (cotización)
      expect(sandra.tienda.slug).toBe('rio-bravo');
      expect(sandra.pedidosPorAceptar).toBe(1);
      expect(sandra.atencion.pedidos.map((p) => p.codigo)).toEqual(['ZA-2026-0006']);
      expect(sandra.atencion.pedidos[0].items.length).toBeGreaterThan(0);
      expect(sandra.ventas.total).toBe(0);

      const oscar = await resumen('oscar', '30d'); // Maquiagro: ZA-2026-0003 confirmado, ZA-2026-0010 en reclamación
      expect(oscar.ventas.porEntregar).toBe(3_920_000);
      expect(oscar.ventas.total).toBe(0); // en reclamación no cuenta como venta del panel
      expect(oscar.comisiones.pendiente).toBe(156_800 + 123_420);
      expect(oscar.pedidosPorAceptar).toBe(0);
      expect(oscar.atencion.pedidos).toEqual([]);
    });

    it('lo que ve Ricardo no cambia por lo que haga Sandra (aislamiento por tienda)', async () => {
      const antes = await resumen('ricardo', '30d');
      const unidad = (
        await sql<{ id: string }>(
          `SELECT u.id FROM producto_unidades u JOIN productos p ON p.id = u.producto_id WHERE p.aliado_id = $1 LIMIT 1`,
          [ids.rioBravo],
        )
      )[0];
      await http
        .patch(`${API}/mi-tienda/inventario/${unidad.id}`)
        .set(conToken('sandra'))
        .send({ cantidad: 0 })
        .expect(200);
      expect(await resumen('ricardo', '30d')).toEqual(antes);
      // y sí lo ve ella
      expect((await resumen('sandra', '30d')).inventario.agotados).toBe(1);
    });

    it('las alertas de inventario traen primero lo agotado y solo de productos activos', async () => {
      const r = await resumen('oscar', '30d'); // guadaña (7 ≤ 8) y motobomba (5 ≤ 5) están en «bajo»
      expect(r.inventario).toEqual({ agotados: 0, bajos: 2 });
      expect(r.atencion.inventario.map((a) => a.estado)).toEqual(['bajo', 'bajo']);
      expect(r.atencion.inventario.map((a) => a.cantidad)).toEqual([5, 7]);

      // desactivar el producto saca sus unidades de las alertas
      const motobomba = (await sql<{ id: string }>(`SELECT id FROM productos WHERE slug LIKE 'motobomba%'`))[0].id;
      await http
        .patch(`${API}/mi-tienda/productos/${motobomba}`)
        .set(conToken('oscar'))
        .send({ activo: false })
        .expect(200);
      expect((await resumen('oscar', '30d')).inventario).toEqual({ agotados: 0, bajos: 1 });
    });

    it('una tienda pendiente de aprobación solo ve ceros reales (sin ventas de ejemplo)', async () => {
      const r = await resumen('nubia', '30d');
      expect(r.tienda).toMatchObject({ slug: 'campo-verde', estado: 'pendiente', verificado: false });
      expect(r.ventas).toEqual({ total: 0, pedidos: 0, anterior: 0, porEntregar: 0 });
      expect(r.ventasPorDia).toHaveLength(30);
      expect(r.ventasPorDia.every((d) => d.ventas === 0 && d.pedidos === 0 && !('ejemplo' in d))).toBe(true);
      expect(r.catalogo).toEqual({ productos: 0, activos: 0 });
    });
  });

  // ───────────────────────── productos ─────────────────────────

  describe('productos', () => {
    let creado: ProductoApi;

    it('lista solo los productos de la tienda, por nombre, paginados de a 10', async () => {
      const res = await http.get(`${API}/mi-tienda/productos`).set(conToken('ricardo')).expect(200);
      expect(res.body.meta).toEqual({ page: 1, perPage: 10, total: 5, totalPages: 1 });
      expect((res.body.data as ProductoApi[]).map((p) => p.nombre)).toEqual([
        'Bandeja de cartón para huevo x30',
        'Concentrado para ponedoras fase 1',
        'Huevo A',
        'Huevo AA',
        'Pollita ponedora 16 semanas',
      ]);
      for (const p of res.body.data as ProductoApi[]) {
        expect(p.aliadoId).toBe(ids.sanIsidro);
        expect(p.unidades.length).toBeGreaterThan(0);
      }
      const pagina = await http.get(`${API}/mi-tienda/productos?perPage=2&page=3`).set(conToken('ricardo')).expect(200);
      expect(pagina.body.meta).toEqual({ page: 3, perPage: 2, total: 5, totalPages: 3 });
      expect(pagina.body.data).toHaveLength(1);
    });

    it('filtra por texto (sin tildes), categoría (slug o UUID), activo y disponibilidad', async () => {
      const buscar = async (consulta: string, quien = 'ricardo') =>
        (await http.get(`${API}/mi-tienda/productos?${consulta}`).set(conToken(quien)).expect(200)).body as {
          data: ProductoApi[];
          meta: { total: number };
        };
      expect((await buscar('q=HUEVO')).data.map((p) => p.nombre)).toEqual([
        'Bandeja de cartón para huevo x30',
        'Huevo A',
        'Huevo AA',
      ]);
      expect((await buscar('q=carton')).meta.total).toBe(1);
      expect((await buscar('categoria=avicultura')).meta.total).toBe(4);
      expect((await buscar(`categoria=${ids.avicultura}`)).meta.total).toBe(4);
      expect((await buscar(`categoriaId=${ids.avicultura}`)).meta.total).toBe(4);
      expect((await buscar('categoria=agroindustria')).meta.total).toBe(1);
      expect((await buscar('activo=true')).meta.total).toBe(5);
      expect((await buscar('activo=false')).meta.total).toBe(0);
      expect((await buscar('disponibilidad=disponible')).meta.total).toBe(5);
      expect((await buscar('disponibilidad=agotado')).meta.total).toBe(0);
      // Maquiagro: la guadaña y la motobomba están en «bajo»
      expect((await buscar('disponibilidad=bajo', 'oscar')).data.map((p) => p.nombre).sort()).toEqual([
        'Guadaña a gasolina 52 cc',
        'Motobomba 2" 6.5 HP',
      ]);
      const mal = await http
        .get(`${API}/mi-tienda/productos?disponibilidad=poco&activo=quizas`)
        .set(conToken('ricardo'))
        .expect(400);
      expect(mal.body.detalles).toMatchObject({ disponibilidad: expect.any(String), activo: expect.any(String) });
    });

    it('el detalle acepta UUID o slug y no muestra productos de otra tienda', async () => {
      const lista = (await http.get(`${API}/mi-tienda/productos`).set(conToken('ricardo'))).body.data as ProductoApi[];
      const huevo = lista.find((p) => p.nombre === 'Huevo AA')!;
      const porSlug = await http.get(`${API}/mi-tienda/productos/${huevo.slug}`).set(conToken('ricardo')).expect(200);
      const porId = await http.get(`${API}/mi-tienda/productos/${huevo.id}`).set(conToken('ricardo')).expect(200);
      expect(porSlug.body).toEqual(porId.body);
      expect(porId.body.unidades[0]).toMatchObject({ abreviatura: 'cubeta', esPrincipal: true, precio: 16_500 });
      expect(porId.body.unidades[0].preciosVolumen.length).toBe(3);

      for (const ref of [huevo.id, huevo.slug]) {
        const res = await http.get(`${API}/mi-tienda/productos/${ref}`).set(conToken('sandra')).expect(404);
        expect(res.body).toEqual({
          codigo: 'PRODUCTO_NO_ENCONTRADO',
          mensaje: 'No encontramos ese producto en tu tienda.',
        });
      }
      await http.get(`${API}/mi-tienda/productos/no-existe`).set(conToken('ricardo')).expect(404);
    });

    it('crea un producto con dos unidades, tramos ordenados, grupo sugerido e inventario con fecha', async () => {
      const res = await http
        .post(`${API}/mi-tienda/productos`)
        .set(conToken('ricardo'))
        .send(nuevoProducto(ids.avicultura))
        .expect(201);
      creado = res.body as ProductoApi;
      expect(creado).toMatchObject({
        slug: 'huevo-aa-premium-cubeta-x30-san-isidro',
        aliadoId: ids.sanIsidro,
        categoriaId: ids.avicultura,
        grupoComparacion: 'huevo-aa-premium-cubeta',
        nombre: 'Huevo AA Premium',
        marca: 'San Isidro',
        imagen: null,
        activo: true,
        destacado: false,
        calificacion: 0,
        numCalificaciones: 0,
      });
      expect(creado.unidades).toHaveLength(2);
      const [cubeta, panal] = creado.unidades;
      expect(cubeta).toMatchObject({ nombre: 'Cubeta x30', abreviatura: 'cubeta', precio: 16_500, esPrincipal: true });
      expect(cubeta.preciosVolumen.map((t) => [t.cantidadMinima, t.precio])).toEqual([
        [10, 16_200],
        [50, 15_800],
      ]);
      expect(cubeta.inventario).toMatchObject({ cantidad: 120, umbralBajo: 20 });
      expect(Date.parse(cubeta.inventario.actualizadoEn)).not.toBeNaN();
      expect(panal).toMatchObject({ abreviatura: 'panal', esPrincipal: false, preciosVolumen: [] });
      expect(panal.inventario).toMatchObject({ cantidad: 0, umbralBajo: 5 });

      // aparece en su lista y en el detalle
      const lista = await http.get(`${API}/mi-tienda/productos?q=premium`).set(conToken('ricardo')).expect(200);
      expect(lista.body.meta.total).toBe(1);
      await http.get(`${API}/mi-tienda/productos/${creado.slug}`).set(conToken('ricardo')).expect(200);
    });

    it('el producto nuevo aparece en el marketplace público, con su tienda', async () => {
      const res = await http.get(`${API}/productos?q=premium`).expect(200);
      expect(res.body.meta.total).toBe(1);
      expect(res.body.data[0]).toMatchObject({
        id: creado.id,
        slug: creado.slug,
        aliado: { slug: 'san-isidro' },
        categoriaSlug: 'avicultura',
      });
      const detalle = await http.get(`${API}/productos/${creado.slug}`).expect(200);
      expect(detalle.body.unidades).toHaveLength(2);
      // y otro vendedor no lo ve en su panel
      const ajeno = await http.get(`${API}/mi-tienda/productos?q=premium`).set(conToken('sandra')).expect(200);
      expect(ajeno.body.meta.total).toBe(0);
    });

    it('un segundo producto con el mismo nombre recibe otra dirección (slug)', async () => {
      const res = await http
        .post(`${API}/mi-tienda/productos`)
        .set(conToken('ricardo'))
        .send(nuevoProducto(ids.avicultura))
        .expect(201);
      expect(res.body.slug).toBe('huevo-aa-premium-cubeta-x30-san-isidro-2');
      await http.delete(`${API}/mi-tienda/productos/${res.body.id}`).set(conToken('ricardo')).expect(204);
    });

    it('rechaza un producto inválido con el detalle de cada campo y no guarda nada', async () => {
      const antes = (await sql<{ n: number }>('SELECT count(*)::int AS n FROM productos'))[0].n;
      const malo = nuevoProducto(ids.avicultura);
      malo.nombre = 'Hu';
      malo.unidades[0].precio = 16_500.5;
      malo.unidades[0].cantidad = -1;
      malo.unidades[0].preciosVolumen = [
        { cantidadMinima: 1, precio: 20_000 },
        { cantidadMinima: 10, precio: 16_000 },
        { cantidadMinima: 20, precio: 16_100 },
      ];
      malo.unidades[1].abreviatura = 'Cubeta';
      const res = await http.post(`${API}/mi-tienda/productos`).set(conToken('ricardo')).send(malo).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(res.body.detalles).toMatchObject({
        nombre: 'Escribe el nombre del producto (mínimo 3 letras).',
        'unidades.0.precio': 'Escribe el precio en pesos enteros, mayor a cero.',
        'unidades.0.cantidad': 'La cantidad debe ser un número entero, desde 0.',
        'unidades.0.tramos.0.cantidadMinima': 'Debe ser un número entero de 2 o más.',
        'unidades.0.tramos.2.precio': 'Debe ser menor que $16.000, el precio del tramo anterior.',
        'unidades.1.abreviatura': 'Otra unidad ya usa esa abreviatura.',
      });
      expect((await sql<{ n: number }>('SELECT count(*)::int AS n FROM productos'))[0].n).toBe(antes);
    });

    it('valida la forma del cuerpo y que exista la categoría', async () => {
      const forma = await http
        .post(`${API}/mi-tienda/productos`)
        .set(conToken('ricardo'))
        .send({ nombre: 5, unidades: 'x' })
        .expect(400);
      expect(forma.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(forma.body.detalles).toHaveProperty('nombre');
      expect(forma.body.detalles).toHaveProperty('unidades');

      const sinUnidades = { ...nuevoProducto(ids.avicultura), unidades: [] };
      const vacio = await http
        .post(`${API}/mi-tienda/productos`)
        .set(conToken('ricardo'))
        .send(sinUnidades)
        .expect(400);
      expect(vacio.body.detalles.unidades).toBe('Agrega al menos una unidad de comercialización.');

      const categoria = await http
        .post(`${API}/mi-tienda/productos`)
        .set(conToken('ricardo'))
        .send(nuevoProducto('00000000-0000-4000-8000-000000000000'))
        .expect(404);
      expect(categoria.body.codigo).toBe('CATEGORIA_NO_ENCONTRADA');
      const noEsUuid = await http
        .post(`${API}/mi-tienda/productos`)
        .set(conToken('ricardo'))
        .send(nuevoProducto('avicultura'))
        .expect(404);
      expect(noEsUuid.body.codigo).toBe('CATEGORIA_NO_ENCONTRADA');
    });

    it('al editar solo renueva la fecha del inventario de la unidad cuya cantidad cambia', async () => {
      // se envejece la fecha de las dos unidades para distinguir «se renovó» de «se conservó»
      await sql(
        `UPDATE inventarios SET actualizado_en = '2026-01-01T08:00:00-05:00' WHERE producto_unidad_id = ANY($1::uuid[])`,
        [creado.unidades.map((u) => u.id)],
      );
      const payload = comoPayload(creado);
      payload.descripcion = 'Seleccionado y empacado en cubeta, con sello de frescura.';
      payload.unidades[0].cantidad = 95;
      const res = await http
        .put(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send(payload)
        .expect(200);
      const editado = res.body as ProductoApi;
      expect(editado.descripcion).toContain('sello de frescura');
      expect(editado.slug).toBe(creado.slug); // la dirección no cambia
      const [cubeta, panal] = editado.unidades;
      expect(cubeta.id).toBe(creado.unidades[0].id);
      expect(cubeta.inventario.cantidad).toBe(95);
      expect(Date.parse(cubeta.inventario.actualizadoEn)).toBeGreaterThan(Date.parse('2026-01-02T00:00:00-05:00'));
      expect(panal.id).toBe(creado.unidades[1].id);
      expect(panal.inventario.actualizadoEn).toBe('2026-01-01T08:00:00-05:00');

      // sin ningún cambio de cantidad, ninguna fecha se mueve
      const igual = await http
        .put(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send(comoPayload(editado))
        .expect(200);
      expect(igual.body.unidades[1].inventario.actualizadoEn).toBe('2026-01-01T08:00:00-05:00');
      expect(igual.body.unidades[0].inventario.actualizadoEn).toBe(cubeta.inventario.actualizadoEn);
      creado = igual.body as ProductoApi;
    });

    it('al editar puede cambiar la principal, intercambiar abreviaturas, reemplazar tramos y agregar o quitar unidades', async () => {
      const payload = comoPayload(creado);
      const [cubeta, panal] = payload.unidades;
      // la principal pasa al panal, las abreviaturas se intercambian y la cubeta pierde sus tramos
      cubeta.esPrincipal = false;
      panal.esPrincipal = true;
      [cubeta.abreviatura, panal.abreviatura] = [panal.abreviatura, cubeta.abreviatura];
      cubeta.preciosVolumen = [];
      panal.preciosVolumen = [{ cantidadMinima: 6, precio: 6_500 }];
      payload.unidades.push({
        nombre: 'Caja x10 cubetas',
        abreviatura: 'caja',
        precio: 160_000,
        esPrincipal: false,
        cantidad: 12,
        umbralBajo: 2,
        preciosVolumen: [],
      });
      const res = await http
        .put(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send(payload)
        .expect(200);
      const p = res.body as ProductoApi;
      expect(p.unidades).toHaveLength(3);
      expect(p.unidades[0]).toMatchObject({ id: panal.id, abreviatura: 'cubeta', esPrincipal: true });
      expect(p.unidades[0].preciosVolumen.map((t) => [t.cantidadMinima, t.precio])).toEqual([[6, 6_500]]);
      expect(p.unidades.find((u) => u.id === cubeta.id)).toMatchObject({
        abreviatura: 'panal',
        esPrincipal: false,
        preciosVolumen: [],
      });
      expect(p.unidades.find((u) => u.abreviatura === 'caja')).toMatchObject({ precio: 160_000, esPrincipal: false });
      // el grupo del comparador se conserva (no se recalcula si ya tenía uno)
      expect(p.grupoComparacion).toBe('huevo-aa-premium-cubeta');

      // quitar la caja (sin pedidos) está permitido
      const sinCaja = comoPayload(p);
      sinCaja.unidades = sinCaja.unidades.filter((u) => u.abreviatura !== 'caja');
      const quitada = await http
        .put(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send(sinCaja)
        .expect(200);
      expect(quitada.body.unidades).toHaveLength(2);
      creado = quitada.body as ProductoApi;
    });

    it('al editar valida igual que al crear y no deja el producto a medias', async () => {
      const antes = (await http.get(`${API}/mi-tienda/productos/${creado.id}`).set(conToken('ricardo'))).body;
      const malo = comoPayload(creado);
      malo.nombre = 'Cambiado';
      malo.unidades[0].preciosVolumen = [{ cantidadMinima: 10, precio: 999_999 }];
      const res = await http
        .put(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send(malo)
        .expect(400);
      expect(res.body.detalles['unidades.0.tramos.0.precio']).toContain('Debe ser menor que');
      expect((await http.get(`${API}/mi-tienda/productos/${creado.id}`).set(conToken('ricardo'))).body).toEqual(antes);
    });

    it('una unidad que está en un pedido en curso o en el historial no se puede quitar', async () => {
      // Río Bravo: «Alevino de tilapia roja» (Millar y Ciento). Millar está en ZA-2026-0006 (creado).
      const alevino = (await http.get(`${API}/mi-tienda/productos?q=tilapia`).set(conToken('sandra'))).body
        .data[0] as ProductoApi;
      const millar = alevino.unidades.find((u) => u.abreviatura === 'millar')!;
      const soloCiento = comoPayload(alevino);
      soloCiento.unidades = soloCiento.unidades.filter((u) => u.id !== millar.id);
      soloCiento.unidades[0].esPrincipal = true;
      const enCurso = await http
        .put(`${API}/mi-tienda/productos/${alevino.id}`)
        .set(conToken('sandra'))
        .send(soloCiento)
        .expect(409);
      expect(enCurso.body).toEqual({
        codigo: 'UNIDAD_CON_PEDIDOS',
        mensaje: 'No puedes quitar «Millar»: el pedido ZA-2026-0006 todavía la incluye.',
      });

      // Ricardo: la «Pollita ponedora» solo está en ZA-2026-0002 (entregado): historial.
      const pollita = (await http.get(`${API}/mi-tienda/productos?q=pollita`).set(conToken('ricardo'))).body
        .data[0] as ProductoApi;
      const reemplazo = comoPayload(pollita);
      reemplazo.unidades = [
        {
          nombre: 'Lote x50',
          abreviatura: 'lote',
          precio: 1_000_000,
          esPrincipal: true,
          cantidad: 5,
          umbralBajo: 1,
          preciosVolumen: [],
        },
      ];
      const historial = await http
        .put(`${API}/mi-tienda/productos/${pollita.id}`)
        .set(conToken('ricardo'))
        .send(reemplazo)
        .expect(409);
      expect(historial.body.codigo).toBe('UNIDAD_CON_PEDIDOS');
      expect(historial.body.mensaje).toContain('ZA-2026-0002');
      // nada cambió
      const igual = (await http.get(`${API}/mi-tienda/productos/${pollita.id}`).set(conToken('ricardo')))
        .body as ProductoApi;
      expect(igual.unidades.map((u) => u.id)).toEqual(pollita.unidades.map((u) => u.id));

      // la unidad que no está en ningún pedido sí se puede quitar
      const sinCiento = comoPayload(alevino);
      sinCiento.unidades = sinCiento.unidades.filter((u) => u.abreviatura !== 'ciento');
      const ok = await http
        .put(`${API}/mi-tienda/productos/${alevino.id}`)
        .set(conToken('sandra'))
        .send(sinCiento)
        .expect(200);
      expect(ok.body.unidades.map((u: UnidadApi) => u.abreviatura)).toEqual(['millar']);
    });

    it('desactivar oculta el producto del marketplace y activarlo lo devuelve', async () => {
      const oculto = await http
        .patch(`${API}/mi-tienda/productos/${creado.slug}`)
        .set(conToken('ricardo'))
        .send({ activo: false })
        .expect(200);
      expect(oculto.body.activo).toBe(false);
      expect((await http.get(`${API}/productos?q=premium`).expect(200)).body.meta.total).toBe(0);
      await http.get(`${API}/productos/${creado.slug}`).expect(404);
      // sigue en su panel, ahora como inactivo
      const suyo = await http.get(`${API}/mi-tienda/productos?activo=false`).set(conToken('ricardo')).expect(200);
      expect(suyo.body.data.map((p: ProductoApi) => p.id)).toEqual([creado.id]);

      const visible = await http
        .patch(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send({ activo: true })
        .expect(200);
      expect(visible.body.activo).toBe(true);
      expect((await http.get(`${API}/productos?q=premium`).expect(200)).body.meta.total).toBe(1);

      const mal = await http
        .patch(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send({ activo: 'si' })
        .expect(400);
      expect(mal.body.detalles).toHaveProperty('activo');
    });

    it('un vendedor no puede editar, ocultar ni eliminar productos de otra tienda', async () => {
      const intentos = [
        () => http.put(`${API}/mi-tienda/productos/${creado.id}`).set(conToken('sandra')).send(comoPayload(creado)),
        () => http.patch(`${API}/mi-tienda/productos/${creado.id}`).set(conToken('sandra')).send({ activo: false }),
        () => http.delete(`${API}/mi-tienda/productos/${creado.id}`).set(conToken('sandra')),
      ];
      for (const intento of intentos) {
        const res = await intento().expect(404);
        expect(res.body.codigo).toBe('PRODUCTO_NO_ENCONTRADO');
      }
      expect((await http.get(`${API}/productos/${creado.slug}`).expect(200)).body.activo).toBe(true);
    });

    it('eliminar: el producto desaparece de todo; con pedidos en curso o historial falla y se puede desactivar', async () => {
      // un pedido en curso lo impide (Maquiagro: ZA-2026-0003 confirmado incluye la guadaña)
      const guadana = (await http.get(`${API}/mi-tienda/productos?q=guadana`).set(conToken('oscar'))).body
        .data[0] as ProductoApi;
      const enCurso = await http.delete(`${API}/mi-tienda/productos/${guadana.id}`).set(conToken('oscar')).expect(409);
      expect(enCurso.body.codigo).toBe('PRODUCTO_CON_PEDIDOS');
      expect(enCurso.body.mensaje).toContain('ZA-2026-0003');
      expect(enCurso.body.mensaje).toContain('desactivarlo');
      await http
        .patch(`${API}/mi-tienda/productos/${guadana.id}`)
        .set(conToken('oscar'))
        .send({ activo: false })
        .expect(200);

      // el historial (pedido ya entregado) también lo impide: la trazabilidad depende del producto
      const pollita = (await http.get(`${API}/mi-tienda/productos?q=pollita`).set(conToken('ricardo'))).body
        .data[0] as ProductoApi;
      const historial = await http
        .delete(`${API}/mi-tienda/productos/${pollita.id}`)
        .set(conToken('ricardo'))
        .expect(409);
      expect(historial.body.codigo).toBe('PRODUCTO_CON_PEDIDOS');
      expect(historial.body.mensaje).toContain('historial');

      // el producto creado en esta prueba no tiene pedidos: se elimina por completo
      const favoritos = await sql(
        `INSERT INTO favoritos (usuario_id, producto_id) SELECT u.id, $1::uuid FROM usuarios u WHERE u.email = 'carlos@demo.zuagroo.test' RETURNING 1`,
        [creado.id],
      );
      expect(favoritos).toHaveLength(1);
      await http.delete(`${API}/mi-tienda/productos/${creado.slug}`).set(conToken('ricardo')).expect(204);
      await http.get(`${API}/mi-tienda/productos/${creado.id}`).set(conToken('ricardo')).expect(404);
      await http.get(`${API}/productos/${creado.slug}`).expect(404);
      const huerfanos = await sql<{ n: number }>(
        `SELECT (SELECT count(*) FROM producto_unidades WHERE producto_id = $1) + (SELECT count(*) FROM favoritos WHERE producto_id = $1) AS n`,
        [creado.id],
      );
      expect(Number(huerfanos[0].n)).toBe(0);
      // y no se puede eliminar dos veces
      await http.delete(`${API}/mi-tienda/productos/${creado.id}`).set(conToken('ricardo')).expect(404);
    });
  });

  // ───────────────────────── inventario ─────────────────────────

  describe('inventario', () => {
    type Fila = {
      productoId: string;
      productoNombre: string;
      productoActivo: boolean;
      categoriaSlug: string;
      marca: string;
      unidadId: string;
      unidadNombre: string;
      abreviatura: string;
      esPrincipal: boolean;
      inventario: { cantidad: number; umbralBajo: number; actualizadoEn: string };
    };
    const filas = async (quien = 'ricardo'): Promise<Fila[]> =>
      (await http.get(`${API}/mi-tienda/inventario`).set(conToken(quien)).expect(200)).body;

    it('devuelve una fila por unidad de SU tienda, por producto', async () => {
      const f = await filas();
      expect(f).toHaveLength(5); // la cubeta premium de las pruebas anteriores ya se eliminó
      expect(f.map((x) => x.productoNombre)).toEqual([
        'Bandeja de cartón para huevo x30',
        'Concentrado para ponedoras fase 1',
        'Huevo A',
        'Huevo AA',
        'Pollita ponedora 16 semanas',
      ]);
      expect(f[0]).toMatchObject({
        productoActivo: true,
        categoriaSlug: 'agroindustria',
        marca: 'EmpaquesEco',
        unidadNombre: 'Paquete x100',
        abreviatura: 'paquete',
        esPrincipal: true,
        inventario: { cantidad: 400, umbralBajo: 60 },
      });
      // incluye las unidades de productos inactivos
      const guadana = (await filas('oscar')).find((x) => x.productoNombre.startsWith('Guadaña'))!;
      expect(guadana.productoActivo).toBe(false);
      // nunca mezcla tiendas
      const ajenas = await sql(
        `SELECT 1 FROM producto_unidades u JOIN productos p ON p.id = u.producto_id WHERE u.id = ANY($1::uuid[]) AND p.aliado_id <> $2`,
        [f.map((x) => x.unidadId), ids.sanIsidro],
      );
      expect(ajenas).toHaveLength(0);
    });

    it('fija la cantidad y renueva la fecha solo si la cantidad cambia', async () => {
      const unidad = (await filas()).find((x) => x.productoNombre === 'Huevo A')!;
      await sql(`UPDATE inventarios SET actualizado_en = '2026-01-01T08:00:00-05:00' WHERE producto_unidad_id = $1`, [
        unidad.unidadId,
      ]);

      // mismo valor de cantidad, otro umbral: se guarda el umbral pero la fecha NO se renueva
      const umbral = await http
        .patch(`${API}/mi-tienda/inventario/${unidad.unidadId}`)
        .set(conToken('ricardo'))
        .send({ cantidad: unidad.inventario.cantidad, umbralBajo: 90 })
        .expect(200);
      expect(umbral.body.inventario).toEqual({
        cantidad: unidad.inventario.cantidad,
        umbralBajo: 90,
        actualizadoEn: '2026-01-01T08:00:00-05:00',
      });

      // sin umbral en el cuerpo: se conserva el actual; la cantidad cambia y la fecha se renueva
      const cambio = await http
        .patch(`${API}/mi-tienda/inventario/${unidad.unidadId}`)
        .set(conToken('ricardo'))
        .send({ cantidad: 7 })
        .expect(200);
      expect(cambio.body).toMatchObject({
        unidadId: unidad.unidadId,
        productoNombre: 'Huevo A',
        inventario: { cantidad: 7, umbralBajo: 90 },
      });
      expect(Date.parse(cambio.body.inventario.actualizadoEn)).toBeGreaterThan(Date.parse('2026-01-02T00:00:00-05:00'));

      // es lo que ve el comprador en el marketplace y en el resumen del vendedor
      const publico = await http.get(`${API}/productos/huevo-a-cubeta-x30-san-isidro`).expect(200);
      expect(publico.body.unidades[0].inventario).toMatchObject({
        cantidad: 7,
        umbralBajo: 90,
        actualizadoEn: cambio.body.inventario.actualizadoEn,
      });
      const resumen = (await http.get(`${API}/mi-tienda/resumen`).set(conToken('ricardo')).expect(200)).body;
      expect(resumen.inventario).toEqual({ agotados: 0, bajos: 1 });
      expect(resumen.atencion.inventario[0]).toMatchObject({
        productoNombre: 'Huevo A',
        unidadId: unidad.unidadId,
        cantidad: 7,
        estado: 'bajo',
      });

      // agotar la unidad
      await http
        .patch(`${API}/mi-tienda/inventario/${unidad.unidadId}`)
        .set(conToken('ricardo'))
        .send({ cantidad: 0 })
        .expect(200);
      const agotada = (await http.get(`${API}/mi-tienda/resumen`).set(conToken('ricardo'))).body;
      expect(agotada.inventario).toEqual({ agotados: 1, bajos: 0 });
      expect(agotada.atencion.inventario[0].estado).toBe('agotado');
      // un producto cuya única unidad está agotada es «agotado» (no «bajo»)
      const porDisponibilidad = async (d: string) =>
        (await http.get(`${API}/mi-tienda/productos?disponibilidad=${d}`).set(conToken('ricardo'))).body.data.map(
          (p: ProductoApi) => p.nombre,
        );
      expect(await porDisponibilidad('agotado')).toEqual(['Huevo A']);
      expect(await porDisponibilidad('bajo')).toEqual([]);
      await http
        .patch(`${API}/mi-tienda/inventario/${unidad.unidadId}`)
        .set(conToken('ricardo'))
        .send({ cantidad: 640, umbralBajo: 80 })
        .expect(200);
    });

    it('la actualización del inventario también mueve la fecha de modificación del producto', async () => {
      const unidad = (await filas()).find((x) => x.productoNombre === 'Huevo AA')!;
      const antes = (await http.get(`${API}/mi-tienda/productos/${unidad.productoId}`).set(conToken('ricardo')))
        .body as ProductoApi;
      await http
        .patch(`${API}/mi-tienda/inventario/${unidad.unidadId}`)
        .set(conToken('ricardo'))
        .send({ cantidad: 481 })
        .expect(200);
      const despues = (await http.get(`${API}/mi-tienda/productos/${unidad.productoId}`).set(conToken('ricardo')))
        .body as ProductoApi;
      expect(Date.parse(despues.actualizadoEn)).toBeGreaterThan(Date.parse(antes.actualizadoEn));
    });

    it('rechaza cantidades inválidas con el detalle de cada campo', async () => {
      const unidad = (await filas()).find((x) => x.productoNombre === 'Huevo AA')!;
      const enviar = (cuerpo: object) =>
        http.patch(`${API}/mi-tienda/inventario/${unidad.unidadId}`).set(conToken('ricardo')).send(cuerpo);
      const negativa = await enviar({ cantidad: -1 }).expect(400);
      expect(negativa.body).toMatchObject({
        codigo: 'VALIDACION_FALLIDA',
        mensaje: 'Revisa la cantidad y el umbral.',
        detalles: { cantidad: 'La cantidad debe ser un número entero, desde 0.' },
      });
      const decimales = await enviar({ cantidad: 5.5, umbralBajo: -3 }).expect(400);
      expect(Object.keys(decimales.body.detalles).sort()).toEqual(['cantidad', 'umbralBajo']);
      const texto = await enviar({ cantidad: 'muchas' }).expect(400);
      expect(texto.body.detalles).toHaveProperty('cantidad');
      await enviar({}).expect(400);
      // nada cambió
      const igual = (await filas()).find((x) => x.unidadId === unidad.unidadId)!;
      expect(igual.inventario.cantidad).toBe(481);
    });

    it('una unidad de otra tienda, inexistente o sin formato de UUID es UNIDAD_NO_ENCONTRADA', async () => {
      const ajena = (await filas('oscar'))[0];
      for (const unidadId of [ajena.unidadId, '00000000-0000-4000-8000-000000000000', 'no-existe']) {
        const res = await http
          .patch(`${API}/mi-tienda/inventario/${unidadId}`)
          .set(conToken('ricardo'))
          .send({ cantidad: 1 })
          .expect(404);
        expect(res.body).toEqual({
          codigo: 'UNIDAD_NO_ENCONTRADA',
          mensaje: 'No encontramos esa unidad en tu tienda.',
        });
      }
      expect((await filas('oscar'))[0].inventario.cantidad).toBe(ajena.inventario.cantidad);
    });
  });

  // ───────────────────────── perfil ─────────────────────────

  describe('perfil de la tienda', () => {
    type Perfil = {
      id: string;
      slug: string;
      nombre: string;
      logo: string;
      verificado: boolean;
      estado: string;
      municipioNombre: string;
      departamentoNombre: string;
      descripcion: string;
      direccion: string;
      telefono: string;
      horario: string;
      metodosPago: string[];
      categoriaIds: string[];
      cobertura: { municipioId: string; costoEnvio: number; diasEntrega: number }[];
      calificacion: number;
      numCalificaciones: number;
    };
    const perfil = async (quien = 'ricardo'): Promise<Perfil> =>
      (await http.get(`${API}/mi-tienda/perfil`).set(conToken(quien)).expect(200)).body;
    const guardar = (quien: string, cuerpo: object) =>
      http.put(`${API}/mi-tienda/perfil`).set(conToken(quien)).send(cuerpo);
    const comoCuerpo = (p: Perfil) => ({
      nombre: p.nombre,
      logo: p.logo,
      descripcion: p.descripcion,
      direccion: p.direccion,
      telefono: p.telefono,
      horario: p.horario,
      metodosPago: p.metodosPago,
      categoriaIds: p.categoriaIds,
      cobertura: p.cobertura,
    });

    it('devuelve el perfil de la tienda del vendedor', async () => {
      const p = await perfil();
      expect(p).toMatchObject({
        id: ids.sanIsidro,
        slug: 'san-isidro',
        nombre: 'Avícola San Isidro',
        logo: '/logos/san-isidro.svg',
        verificado: true,
        estado: 'aprobado',
        municipioNombre: 'Rionegro',
        departamentoNombre: 'Antioquia',
        metodosPago: ['transferencia', 'contraentrega', 'acuerdo'],
      });
      expect(p.categoriaIds).toHaveLength(2);
      expect(p.cobertura).toHaveLength(4);
      expect(p.cobertura[0]).toEqual({ municipioId: expect.any(String), costoEnvio: 8000, diasEntrega: 1 });
      expect(p.calificacion).toBeGreaterThan(0);
      expect((await perfil('sandra')).slug).toBe('rio-bravo');
    });

    it('guarda datos comerciales, categorías y cobertura, y el marketplace lo refleja', async () => {
      const actual = await perfil();
      const cuerpo = {
        ...comoCuerpo(actual),
        descripcion: 'Granja avícola del Oriente antioqueño, con huevo todos los días.',
        telefono: '+57 604 555 0199',
        horario: 'Lun–Vie 7:00 a. m. – 4:00 p. m.',
        metodosPago: ['transferencia', 'efectivo'],
        categoriaIds: [ids.avicultura],
        // se quita un municipio, se cambia el costo de otro y se agrega uno nuevo
        cobertura: [
          { municipioId: ids.rionegro, costoEnvio: 9_000, diasEntrega: 2 },
          { municipioId: ids.bucaramanga, costoEnvio: 120_000, diasEntrega: 4 },
        ],
      };
      const res = await guardar('ricardo', cuerpo).expect(200);
      expect(res.body).toMatchObject({
        descripcion: cuerpo.descripcion,
        telefono: cuerpo.telefono,
        horario: cuerpo.horario,
        metodosPago: ['transferencia', 'efectivo'],
        categoriaIds: [ids.avicultura],
        slug: 'san-isidro', // la dirección pública no cambia
        verificado: true,
      });
      expect(res.body.cobertura).toEqual(
        expect.arrayContaining([
          { municipioId: ids.rionegro, costoEnvio: 9_000, diasEntrega: 2 },
          { municipioId: ids.bucaramanga, costoEnvio: 120_000, diasEntrega: 4 },
        ]),
      );
      expect(res.body.cobertura).toHaveLength(2);
      expect(await perfil()).toEqual(res.body);

      const publica = (await http.get(`${API}/aliados/san-isidro`).expect(200)).body;
      expect(publica).toMatchObject({
        descripcion: cuerpo.descripcion,
        metodosPago: ['transferencia', 'efectivo'],
        categoriaIds: [ids.avicultura],
      });
      expect(publica.cobertura).toHaveLength(2);
      // el cambio no toca a otras tiendas
      expect((await perfil('sandra')).cobertura.length).toBeGreaterThan(0);
      expect((await perfil('sandra')).metodosPago).toEqual(['transferencia', 'acuerdo']);
    });

    it('cambia el nombre y el logo (ruta, URL o imagen pequeña en data URL)', async () => {
      const actual = await perfil();
      const logos = [
        'https://cdn.zuagroo.test/logos/san-isidro.png',
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        '/logos/aliado-nuevo.svg',
      ];
      for (const logo of logos) {
        const res = await guardar('ricardo', {
          ...comoCuerpo(actual),
          nombre: '  Avícola San Isidro S. A. S.  ',
          logo,
        }).expect(200);
        expect(res.body.logo).toBe(logo);
        expect(res.body.nombre).toBe('Avícola San Isidro S. A. S.'); // se recortan los espacios
      }
    });

    it('rechaza un perfil incompleto o con logo inválido, con el detalle de cada campo', async () => {
      const actual = await perfil();
      const res = await guardar('ricardo', {
        ...comoCuerpo(actual),
        nombre: 'A',
        telefono: 'abc',
        logo: 'javascript:alert(1)',
        metodosPago: [],
        categoriaIds: [],
        cobertura: [
          { municipioId: ids.rionegro, costoEnvio: -1, diasEntrega: 0 },
          { municipioId: ids.rionegro, costoEnvio: 1000, diasEntrega: 40 },
        ],
      }).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(res.body.detalles)).toEqual(
        expect.arrayContaining([
          'nombre',
          'telefono',
          'logo',
          'metodosPago',
          'categoriaIds',
          'cobertura.0.costoEnvio',
          'cobertura.0.diasEntrega',
          'cobertura.1',
          'cobertura.1.diasEntrega',
        ]),
      );

      const sinCobertura = await guardar('ricardo', { ...comoCuerpo(actual), cobertura: [] }).expect(400);
      expect(sinCobertura.body.detalles.cobertura).toBe('Agrega al menos un municipio donde entregas.');
      const pesado = await guardar('ricardo', {
        ...comoCuerpo(actual),
        logo: `data:image/png;base64,${'A'.repeat(81_000)}`,
      }).expect(400);
      expect(pesado.body.detalles.logo).toContain('demasiado pesado');
      // el cuerpo con un método de pago inventado se rechaza por forma
      const forma = await guardar('ricardo', { ...comoCuerpo(actual), metodosPago: ['bitcoin'] }).expect(400);
      expect(forma.body.detalles).toHaveProperty('metodosPago');
      // nada se guardó
      expect((await perfil()).nombre).toBe('Avícola San Isidro S. A. S.');
    });

    it('un municipio o una categoría que no existen se responden como no encontrados', async () => {
      const actual = await perfil();
      const municipio = await guardar('ricardo', {
        ...comoCuerpo(actual),
        cobertura: [{ municipioId: '00000000-0000-4000-8000-000000000000', costoEnvio: 1000, diasEntrega: 1 }],
      }).expect(404);
      expect(municipio.body.codigo).toBe('MUNICIPIO_NO_ENCONTRADO');
      const noUuid = await guardar('ricardo', {
        ...comoCuerpo(actual),
        cobertura: [{ municipioId: 'rionegro', costoEnvio: 1000, diasEntrega: 1 }],
      }).expect(404);
      expect(noUuid.body.codigo).toBe('MUNICIPIO_NO_ENCONTRADO');
      const categoria = await guardar('ricardo', {
        ...comoCuerpo(actual),
        categoriaIds: ['00000000-0000-4000-8000-000000000000'],
      }).expect(404);
      expect(categoria.body.codigo).toBe('CATEGORIA_NO_ENCONTRADA');
      // no quedó a medias: la cobertura y las categorías son las de antes
      const despues = await perfil();
      expect(despues.cobertura).toEqual(actual.cobertura);
      expect(despues.categoriaIds).toEqual(actual.categoriaIds);
    });

    it('una tienda pendiente también puede completar su perfil', async () => {
      const actual = await perfil('nubia');
      expect(actual).toMatchObject({ slug: 'campo-verde', estado: 'pendiente', verificado: false });
      const res = await guardar('nubia', { ...comoCuerpo(actual), horario: 'Lun–Sáb 8:00 a. m. – 6:00 p. m.' }).expect(
        200,
      );
      expect(res.body.horario).toBe('Lun–Sáb 8:00 a. m. – 6:00 p. m.');
      expect(res.body.estado).toBe('pendiente');
    });
  });

  // ───────────────────────── zona horaria ─────────────────────────

  describe('día de la venta en hora de Colombia', () => {
    it('una entrega a las 21:30 del 4 de noviembre (02:30 UTC del 5) cuenta como del 4, y la última entrega manda', async () => {
      // ZA-2026-0002 vuelve a entregarse tras una reclamación resuelta: el evento más reciente fija el día de la venta.
      await base!.pool.query(
        `INSERT INTO pedido_eventos (pedido_id, estado_anterior, estado, actor_nombre, actor_rol, created_at)
         SELECT id, 'en_reclamacion', 'entregado', 'Ricardo Gaviria', 'vendedor', '2026-11-05T02:30:00Z' FROM pedidos WHERE codigo = 'ZA-2026-0002'`,
      );
      const r = (await http.get(`${API}/mi-tienda/resumen?periodo=7d`).set(conToken('ricardo')).expect(200)).body;
      expect(r.ventas).toMatchObject({ total: 2_000_000, pedidos: 1 });
      expect(r.ventasPorDia.filter((d: { ventas: number }) => d.ventas > 0)).toEqual([
        { fecha: '2026-11-04', ventas: 2_000_000, pedidos: 1 },
      ]);
      // ya no cuenta el 11 de octubre
      const mes = (await http.get(`${API}/mi-tienda/resumen?periodo=mes`).set(conToken('ricardo')).expect(200)).body;
      expect(mes.ventas.total).toBe(2_000_000);
    });
  });
});
