/**
 * Pruebas e2e de administración (`/admin/*`) y de los cambios en comisiones/liquidaciones. Aprueban y suspenden
 * tiendas, desactivan usuarios, editan reglas de comisión y pagan liquidaciones, así que corren contra una BASE
 * DESECHABLE (ver `helpers/base-desechable.ts`): se crea y se siembra al empezar y se elimina al terminar; los datos de
 * desarrollo no se tocan. Las cifras esperadas son las de los datos de demostración (p. ej. ZA-2026-0002: venta
 * $2.000.000, comisión 3 % = $60.000) y, donde se puede, se cruzan con consultas SQL independientes.
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ComisionesService } from '../src/modules/comisiones/comisiones.service.js';
import { API, CLAVE_DEMO, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';

const base = await crearBaseDesechable('admin');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de admin.\n');
}

interface Fila {
  clave: string;
  etiqueta: string;
  pedidos: number;
  ventas: number;
  comisiones: number;
  netoAliados: number;
}
interface AliadoAdmin {
  id: string;
  slug: string;
  nombre: string;
  estado: string;
  verificado: boolean;
  aprobadoEn?: string;
  suspendidoEn?: string;
  motivoSuspension?: string;
  propietarioNombre: string;
  categorias: string[];
  cobertura: { municipioId: string; costoEnvio: number; diasEntrega: number }[];
  coberturaDetalle: { municipioNombre: string; departamentoNombre: string; costoEnvio: number; diasEntrega: number }[];
  numProductos: number;
  numProductosActivos: number;
  numPedidos: number;
  ventas: number;
  comisionesGeneradas: number;
}
interface Regla {
  id: string;
  alcance: string;
  aliadoId?: string;
  categoriaId?: string;
  tipoOperacion?: string;
  porcentaje: number;
  activo: boolean;
  actualizadoEn: string;
}
interface Evento {
  id: string;
  pedidoId: string;
  estadoAnterior: string | null;
  estado: string;
  actorId: string | null;
  actorNombre: string;
  actorRol: string;
  nota?: string;
  creadoEn: string;
  pedidoCodigo: string;
  aliadoNombre: string;
  total: number;
}

describe.skipIf(!base)('Administración (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const ids: Record<string, string> = {};

  const sql = async <T>(texto: string, parametros: unknown[] = []): Promise<T[]> =>
    (await base!.pool.query(texto, parametros)).rows as T[];
  const cuenta = async (texto: string, parametros: unknown[] = []): Promise<number> =>
    Number((await sql<{ n: string }>(texto, parametros))[0].n);
  const get = (ruta: string, quien = 'admin') => http.get(`${API}${ruta}`).set(conToken(quien));
  const sumar = (filas: Fila[], campo: 'ventas' | 'comisiones') => filas.reduce((s, f) => s + f[campo], 0);

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    tokens.admin = await iniciarSesion(app, 'admin@demo.zuagroo.test');
    tokens.ricardo = await iniciarSesion(app, 'ricardo@san-isidro.demo.zuagroo.test');
    tokens.oscar = await iniciarSesion(app, 'oscar@maquiagro.demo.zuagroo.test');
    tokens.nubia = await iniciarSesion(app, 'nubia@campo-verde.demo.zuagroo.test');
    tokens.comprador = await iniciarSesion(app, 'carlos@demo.zuagroo.test');

    for (const slug of ['san-isidro', 'rio-bravo', 'campo-verde', 'maquiagro', 'granja-cundi']) {
      ids[slug] = (await sql<{ id: string }>(`SELECT id FROM aliados WHERE slug = $1`, [slug]))[0].id;
    }
    for (const slug of ['avicultura', 'maquinaria']) {
      ids[slug] = (await sql<{ id: string }>(`SELECT id FROM categorias WHERE slug = $1`, [slug]))[0].id;
    }
    ids.rionegro = (await sql<{ id: string }>(`SELECT id FROM municipios WHERE nombre = 'Rionegro'`))[0].id;
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  // ───────────────────────── permisos ─────────────────────────

  describe('permisos', () => {
    const rutas: [string, string][] = [
      ['get', '/admin/resumen'],
      ['get', '/admin/usuarios'],
      ['patch', '/admin/usuarios/algo'],
      ['get', '/admin/profesionales'],
      ['patch', '/admin/profesionales/algo'],
      ['get', '/admin/aliados'],
      ['patch', '/admin/aliados/algo/aprobar'],
      ['patch', '/admin/aliados/algo/suspender'],
      ['patch', '/admin/aliados/algo/reactivar'],
      ['get', '/admin/operaciones'],
      ['get', '/admin/comisiones/config'],
      ['put', '/admin/comisiones/config'],
      ['patch', '/admin/liquidaciones/algo/pagar'],
      ['get', '/admin/reportes/ventas'],
      ['get', '/admin/reportes/comisiones'],
    ];
    const llamar = (metodo: string, ruta: string) =>
      (http as unknown as Record<string, (r: string) => request.Test>)[metodo](`${API}${ruta}`);

    it.each(rutas)('%s %s sin token responde NO_AUTENTICADO (401)', async (metodo, ruta) => {
      const res = await llamar(metodo, ruta).send({}).expect(401);
      expect(res.body).toEqual({ codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' });
    });

    it.each(rutas)('%s %s con un vendedor o un comprador responde SIN_PERMISO (403)', async (metodo, ruta) => {
      for (const quien of ['ricardo', 'comprador']) {
        const res = await llamar(metodo, ruta).set(conToken(quien)).send({}).expect(403);
        expect(res.body).toEqual({ codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' });
      }
    });

    it('los permisos se aplican antes que cualquier efecto: un vendedor no puede aprobar ni pagar', async () => {
      await http.patch(`${API}/admin/aliados/${ids['campo-verde']}/aprobar`).set(conToken('nubia')).expect(403);
      expect(
        await cuenta(`SELECT count(*) AS n FROM aliados WHERE slug = 'campo-verde' AND estado = 'pendiente'`),
      ).toBe(1);
      const abierta = (await sql<{ id: string }>(`SELECT id FROM liquidaciones WHERE estado = 'abierta'`))[0].id;
      await http.patch(`${API}/admin/liquidaciones/${abierta}/pagar`).set(conToken('ricardo')).expect(403);
      expect(await cuenta(`SELECT count(*) AS n FROM liquidaciones WHERE estado = 'abierta'`)).toBe(1);
    });
  });

  // ───────────────────────── resumen ─────────────────────────

  describe('resumen del panel general', () => {
    type Resumen = {
      generadoEn: string;
      ventas: { total: number; pedidos: number; enTramite: number; pedidosEnTramite: number };
      comisiones: { generadas: number; porEstado: { estado: string; cantidad: number; base: number; valor: number }[] };
      pedidosPorEstado: { estado: string; cantidad: number; valor: number }[];
      usuarios: {
        total: number;
        activos: number;
        inactivos: number;
        porRol: { rol: string; total: number; activos: number }[];
      };
      aliados: { aprobados: number; pendientes: number; suspendidos: number; total: number };
      ventasPorPeriodo: Fila[];
      ventasPorAliado: Fila[];
      ventasPorCategoria: Fila[];
      atencion: {
        aliadosPorAprobar: number;
        profesionalesPorVerificar: number;
        establecimientosPorAprobar: number;
        reclamacionesAbiertas: number;
        comisionesPorLiquidar: { cantidad: number; valor: number };
        liquidacionesPorPagar: number;
      };
    };
    let r: Resumen;
    beforeAll(async () => {
      r = (await get('/admin/resumen').expect(200)).body;
    });

    it('trae la fecha de generación en hora de Colombia', () => {
      expect(r.generadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}-05:00$/);
    });

    it('ventas: pedidos confirmados, entregados o en reclamación, por subtotal sin transporte', () => {
      // ZA-2026-0001 (7.226.000) + 0002 (2.000.000) + 0003 (3.920.000, confirmado) + 0010 (4.114.000, en reclamación)
      expect(r.ventas).toMatchObject({ total: 17_260_000, pedidos: 4 });
      // en trámite: 0004 (aceptado) + 0005 y 0006 (creados)
      expect(r.ventas).toMatchObject({ enTramite: 2_522_000 + 676_000 + 540_000, pedidosEnTramite: 3 });
    });

    it('los totales cuadran con la base de datos', async () => {
      const [venta] = await sql<{ total: string; n: string }>(
        `SELECT COALESCE(sum(subtotal), 0) AS total, count(*) AS n FROM pedidos WHERE estado IN ('confirmado', 'entregado', 'en_reclamacion')`,
      );
      expect(r.ventas.total).toBe(Number(venta.total));
      expect(r.ventas.pedidos).toBe(Number(venta.n));
      const [comision] = await sql<{ total: string }>(
        `SELECT COALESCE(sum(valor), 0) AS total FROM comisiones WHERE estado <> 'anulada'`,
      );
      expect(r.comisiones.generadas).toBe(Number(comision.total));
      expect(r.comisiones.generadas).toBe(685_150);
      for (const e of r.pedidosPorEstado) {
        expect(e.cantidad).toBe(await cuenta(`SELECT count(*) AS n FROM pedidos WHERE estado = $1`, [e.estado]));
      }
      expect(r.pedidosPorEstado.reduce((s, e) => s + e.cantidad, 0)).toBe(10);
    });

    it('el caso del plan: ZA-2026-0002 → venta $2.000.000, comisión 3 % = $60.000, neto $1.940.000', async () => {
      const sanIsidro = r.ventasPorAliado.find((f) => f.clave === ids['san-isidro'])!;
      expect(sanIsidro).toMatchObject({
        etiqueta: 'Avícola San Isidro',
        pedidos: 1,
        ventas: 2_000_000,
        comisiones: 60_000,
        netoAliados: 1_940_000,
      });
      const pedido = (await get('/pedidos/ZA-2026-0002').expect(200)).body;
      expect(pedido).toMatchObject({
        subtotal: 2_000_000,
        comision: { porcentaje: 3, valor: 60_000, netoAliado: 1_940_000 },
      });
      const avicultura = r.ventasPorCategoria.find((f) => f.clave === ids.avicultura)!;
      expect(avicultura).toMatchObject({ etiqueta: 'Avicultura', pedidos: 1, ventas: 2_000_000, comisiones: 60_000 });
    });

    it('comisiones por estado: siempre los cinco, con cantidad, base y valor', () => {
      expect(r.comisiones.porEstado.map((c) => c.estado)).toEqual([
        'pendiente',
        'confirmada',
        'ajustada',
        'pagada',
        'anulada',
      ]);
      expect(r.comisiones.porEstado.find((c) => c.estado === 'confirmada')).toEqual({
        estado: 'confirmada',
        cantidad: 1,
        base: 2_000_000,
        valor: 60_000,
      });
      expect(r.comisiones.porEstado.find((c) => c.estado === 'ajustada')).toEqual({
        estado: 'ajustada',
        cantidad: 1,
        base: 864_000,
        valor: 25_920,
      });
      expect(r.comisiones.porEstado.find((c) => c.estado === 'pagada')).toEqual({
        estado: 'pagada',
        cantidad: 1,
        base: 7_226_000,
        valor: 216_780,
      });
      expect(r.comisiones.porEstado.find((c) => c.estado === 'anulada')).toMatchObject({ cantidad: 2, valor: 0 });
    });

    it('pedidos por estado en el orden del panel, con los ocho estados', () => {
      expect(r.pedidosPorEstado.map((p) => p.estado)).toEqual([
        'creado',
        'aceptado',
        'confirmado',
        'entregado',
        'rechazado',
        'cancelado',
        'devuelto',
        'en_reclamacion',
      ]);
      expect(r.pedidosPorEstado.find((p) => p.estado === 'creado')).toEqual({
        estado: 'creado',
        cantidad: 2,
        valor: 676_000 + 540_000,
      });
    });

    it('usuarios y tiendas', () => {
      expect(r.usuarios).toMatchObject({ total: 13, activos: 13, inactivos: 0 });
      expect(r.usuarios.porRol).toEqual([
        { rol: 'comprador', total: 3, activos: 3 },
        { rol: 'vendedor', total: 7, activos: 7 },
        { rol: 'admin', total: 1, activos: 1 },
        { rol: 'transportador', total: 1, activos: 1 },
        { rol: 'profesional', total: 1, activos: 1 },
        { rol: 'anfitrion', total: 0, activos: 0 },
      ]);
      expect(r.aliados).toEqual({ aprobados: 6, pendientes: 1, suspendidos: 0, total: 7 });
    });

    it('lo que requiere atención', () => {
      expect(r.atencion).toEqual({
        aliadosPorAprobar: 1,
        profesionalesPorVerificar: 0,
        establecimientosPorAprobar: 0,
        reclamacionesAbiertas: 1,
        comisionesPorLiquidar: { cantidad: 2, valor: 60_000 + 25_920 },
        liquidacionesPorPagar: 1,
      });
    });

    it('ventas por periodo, aliado y categoría suman lo mismo que el total', () => {
      for (const filas of [r.ventasPorPeriodo, r.ventasPorAliado, r.ventasPorCategoria]) {
        expect(sumar(filas, 'ventas')).toBe(r.ventas.total);
        expect(sumar(filas, 'comisiones')).toBe(216_780 + 60_000 + 156_800 + 123_420);
        for (const f of filas) expect(f.netoAliados).toBe(f.ventas - f.comisiones);
      }
      expect(r.ventasPorPeriodo.map((f) => [f.clave, f.etiqueta, f.pedidos])).toEqual([
        ['2026-09', 'sep 2026', 1],
        ['2026-10', 'oct 2026', 3],
      ]);
      const ventas = r.ventasPorAliado.map((f) => f.ventas);
      expect(ventas).toEqual([...ventas].sort((a, b) => b - a));
    });
  });

  // ───────────────────────── usuarios ─────────────────────────

  describe('usuarios', () => {
    type Usuario = {
      id: string;
      nombre: string;
      email: string;
      roles: string[];
      activo: boolean;
      municipioNombre: string;
      departamentoNombre: string;
      aliadoId?: string;
      aliadoNombre?: string;
      numPedidos: number;
    };
    const usuarios = async (
      consulta = '',
    ): Promise<{ data: Usuario[]; meta: { page: number; perPage: number; total: number; totalPages: number } }> =>
      (await get(`/admin/usuarios${consulta}`).expect(200)).body;
    const idDe = async (email: string): Promise<string> =>
      (await sql<{ id: string }>(`SELECT id FROM usuarios WHERE email = $1`, [email]))[0].id;
    const cambiar = (id: string, cuerpo: object) =>
      http.patch(`${API}/admin/usuarios/${id}`).set(conToken('admin')).send(cuerpo);

    it('lista los 13 usuarios con su ubicación, tienda y pedidos, sin exponer la contraseña', async () => {
      const res = await usuarios('?perPage=100');
      expect(res.meta).toEqual({ page: 1, perPage: 100, total: 13, totalPages: 1 });
      expect(JSON.stringify(res)).not.toMatch(/password|hash/i);
      const ricardo = res.data.find((u) => u.email.startsWith('ricardo'))!;
      expect(ricardo).toMatchObject({
        roles: ['vendedor'],
        activo: true,
        municipioNombre: 'Rionegro',
        departamentoNombre: 'Antioquia',
        aliadoId: ids['san-isidro'],
        aliadoNombre: 'Avícola San Isidro',
        numPedidos: 2, // los de su tienda: ZA-2026-0002 y ZA-2026-0009
      });
      const carlos = res.data.find((u) => u.email.startsWith('carlos'))!;
      expect(carlos.numPedidos).toBe(
        await cuenta(
          `SELECT count(*) AS n FROM pedidos p JOIN usuarios u ON u.id = p.comprador_id WHERE u.email = 'carlos@demo.zuagroo.test'`,
        ),
      );
      expect(carlos.aliadoId).toBeUndefined();
      // por nombre (sin tildes ni mayúsculas)
      const esperados = await sql<{ id: string }>(`SELECT id FROM usuarios ORDER BY unaccent(lower(nombre)), id`);
      expect(res.data.map((u) => u.id)).toEqual(esperados.map((u) => u.id));
    });

    it('pagina (50 por defecto) y filtra por rol, estado y texto sin tildes', async () => {
      expect((await usuarios()).meta.perPage).toBe(50);
      const pagina = await usuarios('?perPage=5&page=3');
      expect(pagina.meta).toEqual({ page: 3, perPage: 5, total: 13, totalPages: 3 });
      expect(pagina.data).toHaveLength(3);
      expect((await usuarios('?rol=vendedor')).meta.total).toBe(7);
      expect((await usuarios('?rol=admin')).data.map((u) => u.email)).toEqual(['admin@demo.zuagroo.test']);
      expect((await usuarios('?activo=false')).meta.total).toBe(0);
      expect((await usuarios('?q=GAVIRIA')).data.map((u) => u.email)).toEqual(['ricardo@san-isidro.demo.zuagroo.test']);
      expect((await usuarios('?q=Avicola%20San%20Isidro')).data.map((u) => u.email)).toEqual([
        'ricardo@san-isidro.demo.zuagroo.test',
      ]);
      expect((await usuarios('?q=zzz-nadie')).meta).toMatchObject({ total: 0, totalPages: 1 });
      const mal = await get('/admin/usuarios?rol=rey&activo=quizas&perPage=501').expect(400);
      expect(Object.keys(mal.body.detalles).sort()).toEqual(['activo', 'perPage', 'rol']);
      expect(mal.body.detalles.perPage).toBe('Máximo 500 por página');
    });

    it('acepta hasta 500 por página (la pantalla de usuarios los pide todos de una vez)', async () => {
      const res = await usuarios('?perPage=200');
      expect(res.meta).toEqual({ page: 1, perPage: 200, total: 13, totalPages: 1 });
      expect((await usuarios('?perPage=500')).meta.perPage).toBe(500);
    });

    it('desactiva a otro usuario (ya no puede iniciar sesión) y lo reactiva', async () => {
      const luz = await idDe('luz@demo.zuagroo.test');
      const off = await cambiar(luz, { activo: false }).expect(200);
      expect(off.body).toMatchObject({ id: luz, activo: false, email: 'luz@demo.zuagroo.test' });
      expect((await usuarios('?activo=false')).data.map((u) => u.id)).toEqual([luz]);
      const login = await http
        .post(`${API}/auth/login`)
        .send({ email: 'luz@demo.zuagroo.test', password: CLAVE_DEMO })
        .expect(403);
      expect(login.body.codigo).toBe('USUARIO_INACTIVO');
      expect((await get('/admin/resumen').expect(200)).body.usuarios).toMatchObject({ activos: 12, inactivos: 1 });

      const on = await cambiar(luz, { activo: true }).expect(200);
      expect(on.body.activo).toBe(true);
      await http.post(`${API}/auth/login`).send({ email: 'luz@demo.zuagroo.test', password: CLAVE_DEMO }).expect(200);
    });

    it('un administrador no puede desactivarse ni cambiarse el rol a sí mismo', async () => {
      const yo = await idDe('admin@demo.zuagroo.test');
      const desactivar = await cambiar(yo, { activo: false }).expect(409);
      expect(desactivar.body).toEqual({ codigo: 'NO_A_SI_MISMO', mensaje: 'No puedes desactivar tu propio usuario.' });
      const rol = await cambiar(yo, { rol: 'comprador' }).expect(409);
      expect(rol.body).toEqual({ codigo: 'NO_A_SI_MISMO', mensaje: 'No puedes cambiar tu propio rol.' });
      const mismoRol = await cambiar(yo, { rol: 'admin', activo: true }).expect(200);
      expect(mismoRol.body).toMatchObject({ roles: ['admin'], activo: true });
      expect(
        await cuenta(
          `SELECT count(*) AS n FROM usuarios u JOIN usuarios_roles ur ON ur.usuario_id = u.id JOIN roles r ON r.id = ur.rol_id WHERE r.codigo = 'admin' AND u.activo`,
        ),
      ).toBe(1);
    });

    it('cambia el rol de otro usuario (reemplaza el anterior)', async () => {
      const jhon = await idDe('jhon@demo.zuagroo.test');
      const profesional = await cambiar(jhon, { rol: 'profesional' }).expect(200);
      expect(profesional.body.roles).toEqual(['profesional']);
      expect(await cuenta(`SELECT count(*) AS n FROM usuarios_roles WHERE usuario_id = $1`, [jhon])).toBe(1);
      // al asignar el rol nace su ficha vacía y sin verificar (queda huérfana al devolverlo a comprador, con los datos)
      expect(
        await cuenta(
          `SELECT count(*) AS n FROM profesionales WHERE usuario_id = $1 AND NOT ficha_completa AND NOT verificado`,
          [jhon],
        ),
      ).toBe(1);
      expect((await usuarios('?rol=comprador')).meta.total).toBe(2);
      const vuelta = await cambiar(jhon, { rol: 'comprador' }).expect(200);
      expect(vuelta.body.roles).toEqual(['comprador']);
    });

    it('pasar a vendedor exige que el usuario ya tenga tienda', async () => {
      const jhon = await idDe('jhon@demo.zuagroo.test');
      const sinTienda = await cambiar(jhon, { rol: 'vendedor' }).expect(409);
      expect(sinTienda.body.codigo).toBe('ALIADO_REQUERIDO');
      expect(sinTienda.body.detalles).toEqual({ rol: 'Sin tienda asociada' });
      // quien sí tiene tienda (Nubia, pendiente de aprobación) puede dejar de ser vendedor y volver a serlo
      const nubia = await idDe('nubia@campo-verde.demo.zuagroo.test');
      expect((await cambiar(nubia, { rol: 'comprador' }).expect(200)).body.roles).toEqual(['comprador']);
      const de_vuelta = await cambiar(nubia, { rol: 'vendedor' }).expect(200);
      expect(de_vuelta.body).toMatchObject({ roles: ['vendedor'], aliadoId: ids['campo-verde'] });
    });

    it('valida el cuerpo, el rol y que el usuario exista', async () => {
      const luz = await idDe('luz@demo.zuagroo.test');
      expect((await cambiar(luz, {}).expect(400)).body).toEqual({
        codigo: 'SIN_CAMBIOS',
        mensaje: 'No hay cambios para guardar.',
      });
      const rol = await cambiar(luz, { rol: 'rey' }).expect(400);
      expect(rol.body).toMatchObject({ codigo: 'ROL_INVALIDO', detalles: { rol: 'Rol no válido' } });
      const forma = await cambiar(luz, { activo: 'si' }).expect(400);
      expect(forma.body.codigo).toBe('VALIDACION_FALLIDA');
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-existe']) {
        const res = await cambiar(id, { activo: false }).expect(404);
        expect(res.body).toEqual({ codigo: 'USUARIO_NO_ENCONTRADO', mensaje: 'No encontramos ese usuario.' });
      }
    });
  });

  // ───────────────────────── aliados ─────────────────────────

  describe('aliados (tiendas)', () => {
    type Pagina = { data: AliadoAdmin[]; meta: { page: number; perPage: number; total: number; totalPages: number } };
    const aliados = async (consulta = ''): Promise<Pagina> => (await get(`/admin/aliados${consulta}`).expect(200)).body;
    const accion = (id: string, que: 'aprobar' | 'suspender' | 'reactivar', cuerpo: object = {}) =>
      http.patch(`${API}/admin/aliados/${id}/${que}`).set(conToken('admin')).send(cuerpo);
    const publicas = async (): Promise<string[]> =>
      ((await http.get(`${API}/aliados`).expect(200)).body as { slug: string }[]).map((a) => a.slug);

    it('lista las 7 tiendas con las pendientes primero y con dueño, categorías, cobertura y desempeño', async () => {
      const res = await aliados();
      expect(res.meta).toEqual({ page: 1, perPage: 50, total: 7, totalPages: 1 });
      expect(res.data[0]).toMatchObject({
        slug: 'campo-verde',
        estado: 'pendiente',
        verificado: false,
        propietarioNombre: 'Nubia Rojas',
      });
      expect(res.data[0].aprobadoEn).toBeUndefined();

      const sanIsidro = res.data.find((a) => a.slug === 'san-isidro')!;
      expect(sanIsidro).toMatchObject({
        nombre: 'Avícola San Isidro',
        estado: 'aprobado',
        verificado: true,
        propietarioNombre: 'Ricardo Gaviria',
        categorias: ['Avicultura', 'Agroindustria'],
        numProductos: 5,
        numProductosActivos: 5,
        numPedidos: 2,
        ventas: 2_000_000, // solo ZA-2026-0002 cuenta como venta (ZA-2026-0009 está devuelto)
        comisionesGeneradas: 60_000 + 25_920,
        municipioNombre: 'Rionegro',
        departamentoNombre: 'Antioquia',
      });
      expect(sanIsidro.cobertura).toHaveLength(4);
      expect(sanIsidro.coberturaDetalle).toHaveLength(4);
      expect(sanIsidro.coberturaDetalle[0]).toEqual({
        municipioId: expect.any(String),
        municipioNombre: expect.any(String),
        departamentoNombre: expect.any(String),
        costoEnvio: 8000,
        diasEntrega: 1,
      });
      // los mismos datos que el listado público de la tienda
      const publica = (await http.get(`${API}/aliados/san-isidro`).expect(200)).body;
      expect(sanIsidro).toMatchObject({
        usuarioId: publica.usuarioId,
        email: publica.email,
        categoriaIds: publica.categoriaIds,
        visitas: publica.visitas,
      });
      // el orden: pendientes, luego aprobadas por nombre
      expect(res.data.map((a) => a.estado)).toEqual(['pendiente', ...Array(6).fill('aprobado')]);
    });

    it('filtra por estado y por texto (nombre, dueño, municipio, correo) sin tildes y pagina', async () => {
      expect((await aliados('?estado=pendiente')).data.map((a) => a.slug)).toEqual(['campo-verde']);
      expect((await aliados('?estado=aprobado')).meta.total).toBe(6);
      expect((await aliados('?estado=suspendido')).meta.total).toBe(0);
      expect((await aliados('?q=piscicola')).data.map((a) => a.slug)).toEqual(['rio-bravo']);
      expect((await aliados('?q=Nubia')).data.map((a) => a.slug)).toEqual(['campo-verde']);
      expect((await aliados('?q=rionegro')).data.map((a) => a.slug)).toContain('san-isidro');
      expect((await aliados('?perPage=3&page=2')).data).toHaveLength(3);
      expect((await get('/admin/aliados?estado=raro').expect(400)).body.detalles).toHaveProperty('estado');
    });

    it('una tienda pendiente no aparece en el marketplace ni sus productos, aunque ya los haya cargado', async () => {
      expect(await publicas()).toHaveLength(6);
      expect(await publicas()).not.toContain('campo-verde');
      await http.get(`${API}/aliados/campo-verde`).expect(404);
      const categoria = ids.avicultura;
      const crear = await http
        .post(`${API}/mi-tienda/productos`)
        .set(conToken('nubia'))
        .send({
          nombre: 'Vitaminas para aves',
          categoriaId: categoria,
          marca: 'Campo Verde',
          descripcion: '',
          grupoComparacion: '',
          activo: true,
          unidades: [
            {
              nombre: 'Frasco 500 ml',
              abreviatura: 'frasco',
              precio: 35_000,
              esPrincipal: true,
              preciosVolumen: [],
              cantidad: 40,
              umbralBajo: 5,
            },
          ],
        })
        .expect(201);
      ids.vitaminas = crear.body.id;
      expect((await http.get(`${API}/productos?q=vitaminas`).expect(200)).body.meta.total).toBe(0);
      await http.get(`${API}/productos/${crear.body.slug}`).expect(404);
    });

    it('aprobar: pasa a aprobado y verificado, queda constancia y aparece en el marketplace con sus productos', async () => {
      const res = await accion(ids['campo-verde'], 'aprobar').expect(200);
      expect(res.body).toMatchObject({
        id: ids['campo-verde'],
        slug: 'campo-verde',
        estado: 'aprobado',
        verificado: true,
      });
      expect(Date.parse(res.body.aprobadoEn)).not.toBeNaN();
      expect(res.body.motivoSuspension).toBeUndefined();

      const lista = await publicas();
      expect(lista).toHaveLength(7);
      expect(lista).toContain('campo-verde');
      await http.get(`${API}/aliados/campo-verde`).expect(200);
      const productos = await http.get(`${API}/productos?q=vitaminas`).expect(200);
      expect(productos.body.meta.total).toBe(1);
      expect(productos.body.data[0].aliado.slug).toBe('campo-verde');
      expect((await get('/admin/resumen').expect(200)).body.atencion.aliadosPorAprobar).toBe(0);
      expect((await get('/admin/resumen').expect(200)).body.aliados).toEqual({
        aprobados: 7,
        pendientes: 0,
        suspendidos: 0,
        total: 7,
      });
    });

    it('no se puede aprobar dos veces: TRANSICION_INVALIDA', async () => {
      const res = await accion(ids['campo-verde'], 'aprobar').expect(409);
      expect(res.body).toEqual({
        codigo: 'TRANSICION_INVALIDA',
        mensaje: 'Solo se puede aprobar un aliado que está pendiente.',
      });
    });

    it('suspender exige un motivo de al menos 5 caracteres', async () => {
      for (const cuerpo of [{}, { motivo: '' }, { motivo: '   abc   ' }]) {
        const res = await accion(ids['campo-verde'], 'suspender', cuerpo).expect(400);
        expect(res.body).toEqual({
          codigo: 'MOTIVO_REQUERIDO',
          mensaje: 'Escribe el motivo de la suspensión (mínimo 5 caracteres).',
          detalles: { motivo: 'Obligatorio' },
        });
      }
      expect((await aliados('?estado=suspendido')).meta.total).toBe(0);
      const larga = await accion(ids['campo-verde'], 'suspender', { motivo: 'x'.repeat(501) }).expect(400);
      expect(larga.body.detalles).toHaveProperty('motivo');
    });

    it('suspender: sale del marketplace (con sus productos) y queda el motivo; el dueño todavía la ve', async () => {
      const res = await accion(ids['campo-verde'], 'suspender', {
        motivo: '  Documentos vencidos de la sede  ',
      }).expect(200);
      expect(res.body).toMatchObject({
        estado: 'suspendido',
        motivoSuspension: 'Documentos vencidos de la sede',
        verificado: true,
      });
      expect(Date.parse(res.body.suspendidoEn)).not.toBeNaN();
      expect(res.body.aprobadoEn).toBeDefined();

      expect(await publicas()).toHaveLength(6);
      await http.get(`${API}/aliados/campo-verde`).expect(404);
      expect((await http.get(`${API}/productos?q=vitaminas`).expect(200)).body.meta.total).toBe(0);
      expect((await http.get(`${API}/aliados/campo-verde`).set(conToken('nubia')).expect(200)).body.estado).toBe(
        'suspendido',
      );
      expect((await aliados('?estado=suspendido')).data[0]).toMatchObject({
        slug: 'campo-verde',
        motivoSuspension: 'Documentos vencidos de la sede',
      });
      expect((await get('/admin/resumen').expect(200)).body.aliados).toMatchObject({ suspendidos: 1, aprobados: 6 });
      // y no se puede suspender dos veces
      const otra = await accion(ids['campo-verde'], 'suspender', { motivo: 'Otro motivo cualquiera' }).expect(409);
      expect(otra.body).toEqual({
        codigo: 'TRANSICION_INVALIDA',
        mensaje: 'Solo se puede suspender un aliado aprobado.',
      });
    });

    it('reactivar: vuelve al marketplace y se limpia el motivo', async () => {
      const res = await accion(ids['campo-verde'], 'reactivar').expect(200);
      expect(res.body).toMatchObject({ estado: 'aprobado', verificado: true });
      expect(res.body.motivoSuspension).toBeUndefined();
      expect(res.body.suspendidoEn).toBeUndefined();
      expect(await publicas()).toContain('campo-verde');
      expect((await http.get(`${API}/productos?q=vitaminas`).expect(200)).body.meta.total).toBe(1);
      const otra = await accion(ids['campo-verde'], 'reactivar').expect(409);
      expect(otra.body).toEqual({
        codigo: 'TRANSICION_INVALIDA',
        mensaje: 'Solo se puede reactivar un aliado suspendido.',
      });
    });

    it('suspender una tienda con producto sale de las ventas del marketplace: sus productos dejan de buscarse', async () => {
      await accion(ids['san-isidro'], 'suspender', { motivo: 'Revisión sanitaria en curso' }).expect(200);
      expect((await http.get(`${API}/productos?aliado=${ids['san-isidro']}`).expect(200)).body.meta.total).toBe(0);
      expect((await http.get(`${API}/productos?perPage=100`).expect(200)).body.meta.total).toBe(30 - 5 + 1);
      await accion(ids['san-isidro'], 'reactivar').expect(200);
      expect((await http.get(`${API}/productos?aliado=${ids['san-isidro']}`).expect(200)).body.meta.total).toBe(5);
    });

    it('una tienda recién registrada nace pendiente: no se puede suspender ni reactivar, solo aprobar', async () => {
      await http
        .post(`${API}/auth/register`)
        .send({
          nombre: 'Marta Ríos',
          email: 'marta@nueva-tienda.demo.zuagroo.test',
          telefono: '+57 300 555 0100',
          password: CLAVE_DEMO,
          rol: 'vendedor',
          municipioId: ids.rionegro,
          finca: 'Insumos La Nueva',
        })
        .expect(201);
      const nueva = (await aliados('?estado=pendiente')).data[0];
      expect(nueva).toMatchObject({
        nombre: 'Insumos La Nueva',
        estado: 'pendiente',
        propietarioNombre: 'Marta Ríos',
        numProductos: 0,
        ventas: 0,
      });
      expect((await accion(nueva.id, 'suspender', { motivo: 'No debería poder' }).expect(409)).body.codigo).toBe(
        'TRANSICION_INVALIDA',
      );
      expect((await accion(nueva.id, 'reactivar').expect(409)).body.codigo).toBe('TRANSICION_INVALIDA');
      expect((await accion(nueva.id, 'aprobar').expect(200)).body.estado).toBe('aprobado');
    });

    it('una tienda inexistente (o un id sin formato de UUID) es ALIADO_NO_ENCONTRADO', async () => {
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-existe']) {
        for (const que of ['aprobar', 'suspender', 'reactivar'] as const) {
          const res = await accion(id, que, { motivo: 'Motivo suficiente' }).expect(404);
          expect(res.body).toEqual({ codigo: 'ALIADO_NO_ENCONTRADO', mensaje: 'No encontramos ese aliado.' });
        }
      }
    });
  });

  // ───────────────────────── operaciones ─────────────────────────

  describe('operaciones (bitácora global)', () => {
    type Pagina = { data: Evento[]; meta: { page: number; perPage: number; total: number; totalPages: number } };
    const operaciones = async (consulta = ''): Promise<Pagina> =>
      (await get(`/admin/operaciones${consulta}`).expect(200)).body;

    it('trae todos los eventos de más reciente a más antiguo, con los datos del pedido', async () => {
      const res = await operaciones();
      const total = await cuenta('SELECT count(*) AS n FROM pedido_eventos');
      expect(total).toBe(30);
      expect(res.meta).toEqual({ page: 1, perPage: 30, total: 30, totalPages: 1 });
      expect(res.data).toHaveLength(30);
      const tiempos = res.data.map((e) => Date.parse(e.creadoEn));
      expect(tiempos).toEqual([...tiempos].sort((a, b) => b - a));
      expect(res.data[0]).toMatchObject({
        pedidoCodigo: 'ZA-2026-0006',
        estado: 'creado',
        estadoAnterior: null,
        actorRol: 'comprador',
        aliadoNombre: 'Piscícola Río Bravo',
      });
      expect(res.data[0].total).toBeGreaterThan(0);
      expect(res.data[0].nota).toBe('Cotización enviada.');
      // la nota es opcional: los eventos sin nota no traen el campo
      expect(res.data.find((e) => e.pedidoCodigo === 'ZA-2026-0005' && e.estado === 'creado')).not.toHaveProperty(
        'nota',
      );
      const entrega = res.data.find((e) => e.pedidoCodigo === 'ZA-2026-0002' && e.estado === 'entregado')!;
      expect(entrega).toMatchObject({
        estadoAnterior: 'confirmado',
        actorRol: 'vendedor',
        actorNombre: 'Ricardo Gaviria',
        aliadoNombre: 'Avícola San Isidro',
        total: 2_008_000,
        creadoEn: '2026-10-11T14:00:00-05:00',
      });
      expect(entrega.nota).toContain('Entrega en finca');
      expect(entrega.actorId).toEqual(expect.any(String));
    });

    it('pagina de a 10 (mostrar más)', async () => {
      const p1 = await operaciones('?perPage=10&page=1');
      const p2 = await operaciones('?perPage=10&page=2');
      expect(p1.meta).toEqual({ page: 1, perPage: 10, total: 30, totalPages: 3 });
      expect(p1.data).toHaveLength(10);
      expect(p2.data).toHaveLength(10);
      expect(new Set([...p1.data, ...p2.data].map((e) => e.id)).size).toBe(20);
      expect((await operaciones('?perPage=10&page=9')).data).toEqual([]);
    });

    it('acepta hasta 10 000 por página (la exportación a CSV pide toda la bitácora de una vez)', async () => {
      const res = await operaciones('?perPage=10000');
      expect(res.meta).toEqual({ page: 1, perPage: 10_000, total: 30, totalPages: 1 });
      expect(res.data).toHaveLength(30);
    });

    it('filtra por estado al que pasó, rol del actor, tienda y código del pedido (coinciden con SQL)', async () => {
      const reclamacion = await operaciones('?estado=en_reclamacion');
      expect(reclamacion.meta.total).toBe(
        await cuenta(`SELECT count(*) AS n FROM pedido_eventos WHERE estado = 'en_reclamacion'`),
      );
      expect(reclamacion.data.every((e) => e.estado === 'en_reclamacion' && e.pedidoCodigo === 'ZA-2026-0010')).toBe(
        true,
      );

      const compradores = await operaciones('?actorRol=comprador&perPage=100');
      expect(compradores.meta.total).toBe(
        await cuenta(`SELECT count(*) AS n FROM pedido_eventos WHERE actor_rol = 'comprador'`),
      );
      expect(compradores.data.every((e) => e.actorRol === 'comprador')).toBe(true);
      expect((await operaciones('?actorRol=admin')).data.map((e) => [e.pedidoCodigo, e.estado])).toEqual([
        ['ZA-2026-0009', 'devuelto'],
      ]);
      expect((await operaciones('?actorRol=sistema')).meta.total).toBe(0);

      const deSanIsidro = await operaciones(`?aliadoId=${ids['san-isidro']}&perPage=100`);
      expect(deSanIsidro.meta.total).toBe(
        await cuenta(
          `SELECT count(*) AS n FROM pedido_eventos e JOIN pedidos p ON p.id = e.pedido_id WHERE p.aliado_id = $1`,
          [ids['san-isidro']],
        ),
      );
      expect(deSanIsidro.data.every((e) => e.aliadoNombre === 'Avícola San Isidro')).toBe(true);

      const porCodigo = await operaciones('?q=0002&perPage=100');
      expect(porCodigo.meta.total).toBe(4);
      expect(porCodigo.data.every((e) => e.pedidoCodigo === 'ZA-2026-0002')).toBe(true);
      expect((await operaciones('?q=za-2026-00')).meta.total).toBe(30);

      const combinado = await operaciones(`?estado=entregado&aliadoId=${ids['san-isidro']}&actorRol=vendedor`);
      expect(combinado.data.map((e) => e.pedidoCodigo)).toEqual(['ZA-2026-0002', 'ZA-2026-0009']); // la entrega más reciente primero
    });

    it('filtra por días (hora de Colombia, inclusivos)', async () => {
      const octubre = await operaciones('?desde=2026-10-01&hasta=2026-10-31&perPage=100');
      expect(octubre.meta.total).toBe(
        await cuenta(
          `SELECT count(*) AS n FROM pedido_eventos WHERE (created_at AT TIME ZONE 'America/Bogota')::date BETWEEN '2026-10-01' AND '2026-10-31'`,
        ),
      );
      expect(octubre.data.length).toBeGreaterThan(0);
      expect(octubre.data.every((e) => e.creadoEn.startsWith('2026-10'))).toBe(true);
      // un solo día
      const uno = await operaciones('?desde=2026-10-11&hasta=2026-10-11');
      expect(uno.data.map((e) => [e.pedidoCodigo, e.estado])).toEqual([['ZA-2026-0002', 'entregado']]);
      // solo `desde` o solo `hasta`
      expect((await operaciones('?desde=2026-11-01&perPage=100')).data.every((e) => e.creadoEn >= '2026-11-01')).toBe(
        true,
      );
      expect((await operaciones('?hasta=2026-09-30&perPage=100')).data.every((e) => e.creadoEn < '2026-10-01')).toBe(
        true,
      );
      expect((await operaciones('?desde=2026-12-01')).meta.total).toBe(0);
      expect((await operaciones('?desde=2026-11-01&hasta=2026-10-01')).meta.total).toBe(0);
    });

    it('un evento de las 21:30 en Colombia (02:30 UTC del día siguiente) pertenece al día de Colombia', async () => {
      await sql(
        `INSERT INTO pedido_eventos (pedido_id, estado_anterior, estado, actor_nombre, actor_rol, created_at)
         SELECT id, 'creado', 'aceptado', 'Sistema', 'sistema', '2026-12-05T02:30:00Z' FROM pedidos WHERE codigo = 'ZA-2026-0005'`,
      );
      const del4 = await operaciones('?desde=2026-12-04&hasta=2026-12-04');
      expect(del4.data.map((e) => [e.pedidoCodigo, e.actorRol, e.creadoEn])).toEqual([
        ['ZA-2026-0005', 'sistema', '2026-12-04T21:30:00-05:00'],
      ]);
      expect((await operaciones('?desde=2026-12-05&hasta=2026-12-05')).meta.total).toBe(0);
      expect((await operaciones('?actorRol=sistema')).meta.total).toBe(1);
    });

    it('valida los filtros', async () => {
      const mal = await get('/admin/operaciones?estado=volando&actorRol=robot&aliadoId=x&perPage=10001').expect(400);
      expect(Object.keys(mal.body.detalles).sort()).toEqual(['actorRol', 'aliadoId', 'estado', 'perPage']);
      expect(mal.body.detalles.perPage).toBe('Máximo 10000 por página');
      for (const campo of ['desde', 'hasta']) {
        for (const valor of ['2026-02-31', '2026-13-01', 'ayer']) {
          const res = await get(`/admin/operaciones?${campo}=${valor}`).expect(400);
          expect(res.body.detalles[campo]).toBe('Usa el formato AAAA-MM-DD');
        }
      }
    });
  });

  // ───────────────────────── reportes ─────────────────────────

  describe('reportes', () => {
    type Ventas = {
      desde?: string;
      hasta?: string;
      totales: { pedidos: number; ventas: number; comisiones: number; netoAliados: number; ticketPromedio: number };
      porPeriodo: Fila[];
      porAliado: Fila[];
      porCategoria: Fila[];
    };
    type Comisiones = {
      desde?: string;
      hasta?: string;
      totalGenerado: number;
      porPagar: number;
      pagado: number;
      porEstado: { estado: string; cantidad: number; base: number; valor: number }[];
    };
    const ventas = async (consulta = ''): Promise<Ventas> =>
      (await get(`/admin/reportes/ventas${consulta}`).expect(200)).body;
    const comisiones = async (consulta = ''): Promise<Comisiones> =>
      (await get(`/admin/reportes/comisiones${consulta}`).expect(200)).body;

    it('ventas de todo el histórico: totales, ticket promedio y desglose por periodo, aliado y categoría', async () => {
      const r = await ventas();
      expect(r.desde).toBeUndefined();
      expect(r.hasta).toBeUndefined();
      expect(r.totales).toEqual({
        pedidos: 4,
        ventas: 17_260_000,
        comisiones: 557_000,
        netoAliados: 16_703_000,
        ticketPromedio: 4_315_000,
      });
      for (const filas of [r.porPeriodo, r.porAliado, r.porCategoria]) {
        expect(sumar(filas, 'ventas')).toBe(r.totales.ventas);
        expect(sumar(filas, 'comisiones')).toBe(r.totales.comisiones);
      }
      expect(r.porPeriodo.map((f) => [f.clave, f.pedidos, f.ventas, f.comisiones, f.netoAliados])).toEqual([
        ['2026-09', 1, 7_226_000, 216_780, 7_009_220],
        ['2026-10', 3, 10_034_000, 340_220, 9_693_780],
      ]);
      expect(r.porAliado.map((f) => f.etiqueta)).toEqual([
        'Maquiagro Santander',
        'Alimentos y Granja Cundi',
        'Avícola San Isidro',
      ]);
      expect(r.porAliado[0]).toMatchObject({
        pedidos: 2,
        ventas: 3_920_000 + 4_114_000,
        comisiones: 156_800 + 123_420,
      });
      expect(r.porCategoria.map((f) => f.etiqueta)).toEqual([
        'Porcicultura',
        'Agricultura',
        'Maquinaria',
        'Avicultura',
      ]);
    });

    it('ventas entre dos meses (inclusivos) y con un solo extremo', async () => {
      const octubre = await ventas('?desde=2026-10&hasta=2026-10');
      expect(octubre).toMatchObject({ desde: '2026-10', hasta: '2026-10' });
      expect(octubre.totales).toMatchObject({ pedidos: 3, ventas: 10_034_000, comisiones: 340_220 });
      expect(octubre.porPeriodo.map((f) => f.clave)).toEqual(['2026-10']);
      expect((await ventas('?desde=2026-09&hasta=2026-09')).totales).toMatchObject({ pedidos: 1, ventas: 7_226_000 });
      expect((await ventas('?desde=2026-10')).totales.pedidos).toBe(3);
      expect((await ventas('?hasta=2026-09')).totales.pedidos).toBe(1);
      expect((await ventas('?desde=2026-09&hasta=2026-10')).totales.pedidos).toBe(4);
    });

    it('un periodo sin ventas da todo en cero (sin dividir entre cero)', async () => {
      for (const consulta of ['?desde=2027-01', '?hasta=2026-08', '?desde=2026-11&hasta=2026-11']) {
        const r = await ventas(consulta);
        expect(r.totales).toEqual({ pedidos: 0, ventas: 0, comisiones: 0, netoAliados: 0, ticketPromedio: 0 });
        expect(r.porPeriodo).toEqual([]);
        expect(r.porAliado).toEqual([]);
        expect(r.porCategoria).toEqual([]);
      }
    });

    it('ventas por categoría: un pedido con ítems de varias categorías reparte la comisión en proporción y la suma cuadra', async () => {
      // Pedido de prueba de Maquiagro: urea (agricultura) $600.000 + motobomba (maquinaria) $400.000, comisión $33.333.
      const [urea] = await sql<{ id: string; unidad: string; categoria: string }>(
        `SELECT p.id, u.id AS unidad, p.categoria_id AS categoria FROM productos p JOIN producto_unidades u ON u.producto_id = p.id WHERE p.slug LIKE 'urea-46%'`,
      );
      const [motobomba] = await sql<{ id: string; unidad: string; categoria: string }>(
        `SELECT p.id, u.id AS unidad, p.categoria_id AS categoria FROM productos p JOIN producto_unidades u ON u.producto_id = p.id WHERE p.slug LIKE 'motobomba%'`,
      );
      const [pedido] = await sql<{ id: string }>(
        `INSERT INTO pedidos (codigo, comprador_id, aliado_id, estado, subtotal, costo_transporte, total, metodo_pago, municipio_entrega_id, created_at)
         SELECT 'ZA-2026-9001', u.id, $1, 'confirmado', 1000000, 0, 1000000, 'transferencia', $2, '2026-10-20T10:00:00-05:00'
           FROM usuarios u WHERE u.email = 'carlos@demo.zuagroo.test' RETURNING id`,
        [ids.maquiagro, ids.rionegro],
      );
      try {
        await sql(
          `INSERT INTO pedido_items (pedido_id, posicion, producto_id, producto_unidad_id, nombre_producto, nombre_unidad, cantidad, precio_unitario, subtotal)
           VALUES ($1, 0, $2, $3, 'Urea 46 %', 'Bulto 50 kg', 6, 100000, 600000), ($1, 1, $4, $5, 'Motobomba', 'Unidad', 1, 400000, 400000)`,
          [pedido.id, urea.id, urea.unidad, motobomba.id, motobomba.unidad],
        );
        await sql(
          `INSERT INTO comisiones (pedido_id, aliado_id, categoria_id, base, porcentaje, valor, neto_aliado, estado)
           VALUES ($1, $2, $3, 1000000, 3.33, 33333, 966667, 'pendiente')`,
          [pedido.id, ids.maquiagro, urea.categoria],
        );
        const nuevo = await ventas();
        expect(nuevo.totales.ventas).toBe(17_260_000 + 1_000_000);
        expect(nuevo.totales.comisiones).toBe(557_000 + 33_333);
        const agricultura = nuevo.porCategoria.find((f) => f.clave === urea.categoria)!;
        const maquinaria = nuevo.porCategoria.find((f) => f.clave === motobomba.categoria)!;
        // 33.333 × 600.000 / 1.000.000 = 19.999,8 → $20.000 para la urea; al último ítem le queda lo que falta ($13.333)
        expect(agricultura).toMatchObject({ ventas: 4_114_000 + 600_000, comisiones: 123_420 + 20_000, pedidos: 2 });
        expect(maquinaria).toMatchObject({ ventas: 3_920_000 + 400_000, comisiones: 156_800 + 13_333, pedidos: 2 });
        for (const filas of [nuevo.porPeriodo, nuevo.porAliado, nuevo.porCategoria]) {
          expect(sumar(filas, 'ventas')).toBe(nuevo.totales.ventas);
          expect(sumar(filas, 'comisiones')).toBe(nuevo.totales.comisiones);
        }
      } finally {
        await sql(`DELETE FROM comisiones WHERE pedido_id = $1`, [pedido.id]);
        await sql(`DELETE FROM pedido_items WHERE pedido_id = $1`, [pedido.id]);
        await sql(`DELETE FROM pedidos WHERE id = $1`, [pedido.id]);
      }
      expect((await ventas()).totales.ventas).toBe(17_260_000);
    });

    it('el mes de un pedido es el de Colombia: creado a las 21:00 del 31 de octubre (02:00 UTC del 1 de noviembre) es de octubre', async () => {
      await sql(`UPDATE pedidos SET created_at = '2026-11-01T02:00:00Z' WHERE codigo = 'ZA-2026-0003'`);
      try {
        // ZA-2026-0003 (confirmado, $3.920.000) sigue siendo de octubre en hora de Colombia
        expect((await ventas('?desde=2026-10&hasta=2026-10')).totales.ventas).toBe(10_034_000);
        expect((await ventas('?desde=2026-11&hasta=2026-11')).totales.pedidos).toBe(0);
        // creado a las 00:30 del 1 de noviembre en Colombia (05:30 UTC) ya es de noviembre
        await sql(`UPDATE pedidos SET created_at = '2026-11-01T05:30:00Z' WHERE codigo = 'ZA-2026-0003'`);
        expect((await ventas('?desde=2026-11&hasta=2026-11')).totales).toMatchObject({ pedidos: 1, ventas: 3_920_000 });
        expect((await ventas('?desde=2026-10&hasta=2026-10')).totales.ventas).toBe(10_034_000 - 3_920_000);
      } finally {
        await sql(`UPDATE pedidos SET created_at = '2026-10-28T10:40:00-05:00' WHERE codigo = 'ZA-2026-0003'`);
      }
      expect((await ventas('?desde=2026-10&hasta=2026-10')).totales.ventas).toBe(10_034_000);
    });

    it('valida el formato y el orden de los meses: PERIODO_INVALIDO', async () => {
      for (const ruta of ['ventas', 'comisiones']) {
        for (const consulta of ['?desde=2026-13', '?hasta=octubre', '?desde=2026-1', '?desde=2026-11&hasta=2026-09']) {
          const res = await get(`/admin/reportes/${ruta}${consulta}`).expect(400);
          expect(res.body.codigo).toBe('PERIODO_INVALIDO');
        }
      }
      expect((await get('/admin/reportes/ventas?desde=2026-13').expect(400)).body.mensaje).toBe(
        'El periodo debe tener el formato AAAA-MM.',
      );
      expect((await get('/admin/reportes/ventas?desde=2026-11&hasta=2026-09').expect(400)).body.mensaje).toBe(
        'El mes inicial no puede ser posterior al final.',
      );
    });

    it('comisiones: los cinco estados, lo generado (sin anuladas), lo por pagar y lo pagado', async () => {
      const r = await comisiones();
      expect(r.porEstado.map((e) => e.estado)).toEqual(['pendiente', 'confirmada', 'ajustada', 'pagada', 'anulada']);
      expect(r.totalGenerado).toBe(685_150);
      expect(r.porPagar).toBe(60_000 + 25_920);
      expect(r.pagado).toBe(216_780);
      expect(r.porEstado.find((e) => e.estado === 'anulada')).toMatchObject({ cantidad: 2, valor: 0 });
      for (const e of r.porEstado) {
        expect(e.cantidad).toBe(await cuenta(`SELECT count(*) AS n FROM comisiones WHERE estado = $1`, [e.estado]));
      }
    });

    it('comisiones por mes de creación', async () => {
      const septiembre = await comisiones('?desde=2026-09&hasta=2026-09');
      expect(septiembre).toMatchObject({
        desde: '2026-09',
        hasta: '2026-09',
        totalGenerado: 216_780,
        porPagar: 0,
        pagado: 216_780,
      });
      expect(septiembre.porEstado).toHaveLength(5);
      const noviembre = await comisiones('?desde=2026-11');
      expect(noviembre.totalGenerado).toBe(63_050 + 20_280 + 18_900); // ZA-2026-0004, 0005 y 0006
      expect(noviembre.pagado).toBe(0);
      const vacio = await comisiones('?desde=2027-01');
      expect(vacio).toMatchObject({ totalGenerado: 0, porPagar: 0, pagado: 0 });
      expect(vacio.porEstado).toHaveLength(5);
    });
  });

  // ───────────────────────── reglas de comisión ─────────────────────────

  describe('configuración de comisiones', () => {
    const reglas = async (): Promise<Regla[]> => (await get('/admin/comisiones/config').expect(200)).body;
    const guardar = (cuerpo: object) => http.put(`${API}/admin/comisiones/config`).set(conToken('admin')).send(cuerpo);
    const calcular = (aliadoId: string, categoriaId: string, origen: 'carrito' | 'cotizacion' = 'carrito') =>
      app.get(ComisionesService, { strict: false }).calcularParaVenta(2_000_000, { aliadoId, categoriaId, origen });
    let reglaRioBravo: Regla;

    it('lista todas las reglas, activas e inactivas, de la más general a la más específica', async () => {
      const lista = await reglas();
      expect(lista.map((r) => r.alcance)).toEqual(['global', 'operacion', 'categoria', 'aliado']);
      expect(lista[0]).toEqual({
        id: expect.any(String),
        alcance: 'global',
        porcentaje: 3,
        activo: true,
        actualizadoEn: expect.any(String),
      });
      expect(lista[1]).toMatchObject({ alcance: 'operacion', tipoOperacion: 'cotizacion', porcentaje: 3.5 });
      expect(lista[2]).toMatchObject({ alcance: 'categoria', categoriaId: ids.maquinaria, porcentaje: 4 });
      expect(lista[3]).toMatchObject({ alcance: 'aliado', porcentaje: 2.5 });
      expect(lista[0].aliadoId).toBeUndefined();
    });

    it('crea una regla por aliado (sin `id`) y se aplica a las ventas nuevas de ese aliado', async () => {
      // antes: Río Bravo cae en la regla global (3 %) → $2.000.000 × 3 % = $60.000
      expect(await calcular(ids['rio-bravo'], ids.avicultura)).toMatchObject({
        porcentaje: 3,
        valor: 60_000,
        netoAliado: 1_940_000,
      });
      const res = await guardar({
        alcance: 'aliado',
        aliadoId: ids['rio-bravo'],
        porcentaje: 1.5,
        activo: true,
      }).expect(200);
      reglaRioBravo = res.body;
      expect(reglaRioBravo).toEqual({
        id: expect.any(String),
        alcance: 'aliado',
        aliadoId: ids['rio-bravo'],
        porcentaje: 1.5,
        activo: true,
        actualizadoEn: expect.any(String),
      });
      expect(await reglas()).toHaveLength(5);
      expect(await calcular(ids['rio-bravo'], ids.avicultura)).toMatchObject({
        porcentaje: 1.5,
        valor: 30_000,
        netoAliado: 1_970_000,
      });
      // los demás siguen igual
      expect((await calcular(ids['san-isidro'], ids.avicultura)).porcentaje).toBe(3);
      expect((await calcular(ids['san-isidro'], ids.maquinaria)).porcentaje).toBe(4);
    });

    it('una sola regla ACTIVA por alcance y objetivo: la segunda es REGLA_DUPLICADA', async () => {
      const dup = await guardar({ alcance: 'aliado', aliadoId: ids['rio-bravo'], porcentaje: 5, activo: true }).expect(
        409,
      );
      expect(dup.body.codigo).toBe('REGLA_DUPLICADA');
      expect((await guardar({ alcance: 'global', porcentaje: 1, activo: true }).expect(409)).body.codigo).toBe(
        'REGLA_DUPLICADA',
      );
      expect(
        (await guardar({ alcance: 'operacion', tipoOperacion: 'cotizacion', porcentaje: 1, activo: true }).expect(409))
          .body.codigo,
      ).toBe('REGLA_DUPLICADA');
      expect(
        (await guardar({ alcance: 'categoria', categoriaId: ids.maquinaria, porcentaje: 1, activo: true }).expect(409))
          .body.codigo,
      ).toBe('REGLA_DUPLICADA');
      expect(await reglas()).toHaveLength(5);
    });

    it('una regla inactiva sí puede existir, pero no se puede reactivar mientras la otra siga activa', async () => {
      const inactiva = (
        await guardar({ alcance: 'aliado', aliadoId: ids['rio-bravo'], porcentaje: 5, activo: false }).expect(200)
      ).body as Regla;
      expect(inactiva.activo).toBe(false);
      expect((await guardar({ ...inactiva, activo: true }).expect(409)).body.codigo).toBe('REGLA_DUPLICADA');
      // la inactiva no se usa al calcular
      expect((await calcular(ids['rio-bravo'], ids.avicultura)).porcentaje).toBe(1.5);
      // desactivar la primera libera el objetivo: ahora sí se puede activar la otra
      await guardar({ ...reglaRioBravo, activo: false }).expect(200);
      expect((await calcular(ids['rio-bravo'], ids.avicultura)).porcentaje).toBe(3); // sin regla activa del aliado → global
      const activada = await guardar({ ...inactiva, activo: true }).expect(200);
      expect(activada.body).toMatchObject({ id: inactiva.id, porcentaje: 5, activo: true });
      expect((await calcular(ids['rio-bravo'], ids.avicultura)).porcentaje).toBe(5);
      // se deja la configuración como estaba para las siguientes pruebas
      await guardar({ ...activada.body, activo: false }).expect(200);
      await guardar({ ...reglaRioBravo, activo: true }).expect(200);
    });

    it('el porcentaje va de 0 a 100 (extremos incluidos)', async () => {
      for (const porcentaje of [-1, -0.01, 100.01, 150]) {
        const res = await guardar({ ...reglaRioBravo, porcentaje }).expect(400);
        expect(res.body).toEqual({
          codigo: 'PORCENTAJE_INVALIDO',
          mensaje: 'El porcentaje debe estar entre 0 y 100.',
          detalles: { porcentaje: 'Entre 0 y 100' },
        });
      }
      expect((await guardar({ ...reglaRioBravo, porcentaje: 100 }).expect(200)).body.porcentaje).toBe(100);
      expect((await guardar({ ...reglaRioBravo, porcentaje: 0 }).expect(200)).body.porcentaje).toBe(0);
      expect((await guardar({ ...reglaRioBravo, porcentaje: 2.456 }).expect(200)).body.porcentaje).toBe(2.46);
      expect((await guardar({ ...reglaRioBravo, porcentaje: 1.5 }).expect(200)).body.porcentaje).toBe(1.5);
      const forma = await guardar({ ...reglaRioBravo, porcentaje: 'mucho', activo: 'si' }).expect(400);
      expect(forma.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(forma.body.detalles).sort()).toEqual(['activo', 'porcentaje']);
    });

    it('cada alcance exige su objetivo y este debe existir', async () => {
      const casos: [object, string][] = [
        [{ alcance: 'aliado', porcentaje: 2, activo: true }, 'aliadoId'],
        [{ alcance: 'categoria', porcentaje: 2, activo: true }, 'categoriaId'],
        [{ alcance: 'operacion', porcentaje: 2, activo: true }, 'tipoOperacion'],
        [
          { alcance: 'aliado', aliadoId: '00000000-0000-4000-8000-000000000000', porcentaje: 2, activo: true },
          'aliadoId',
        ],
        [{ alcance: 'categoria', categoriaId: 'no-existe', porcentaje: 2, activo: true }, 'categoriaId'],
      ];
      for (const [cuerpo, campo] of casos) {
        const res = await guardar(cuerpo).expect(400);
        expect(res.body.codigo).toBe('OBJETIVO_REQUERIDO');
        expect(res.body.detalles).toEqual({ [campo]: 'Obligatorio' });
      }
      const alcance = await guardar({ alcance: 'inventado', porcentaje: 2, activo: true }).expect(400);
      expect(alcance.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(alcance.body.detalles).toHaveProperty('alcance');
      const tipo = await guardar({
        alcance: 'operacion',
        tipoOperacion: 'trueque',
        porcentaje: 2,
        activo: true,
      }).expect(400);
      expect(tipo.body.detalles).toHaveProperty('tipoOperacion');
    });

    it('editar una regla que no existe es REGLA_NO_ENCONTRADA', async () => {
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-existe']) {
        const res = await guardar({ id, alcance: 'global', porcentaje: 3, activo: true }).expect(404);
        expect(res.body).toEqual({ codigo: 'REGLA_NO_ENCONTRADA', mensaje: 'No encontramos esa regla.' });
      }
    });

    it('al cambiar de alcance la regla queda limpia del objetivo anterior', async () => {
      const res = await guardar({
        id: reglaRioBravo.id,
        alcance: 'operacion',
        tipoOperacion: 'carrito',
        porcentaje: 2.5,
        activo: true,
      }).expect(200);
      expect(res.body).toEqual({
        id: reglaRioBravo.id,
        alcance: 'operacion',
        tipoOperacion: 'carrito',
        porcentaje: 2.5,
        activo: true,
        actualizadoEn: expect.any(String),
      });
      const [fila] = await sql<{ aliado_id: string | null; categoria_id: string | null }>(
        `SELECT aliado_id, categoria_id FROM comision_config WHERE id = $1`,
        [reglaRioBravo.id],
      );
      expect(fila).toEqual({ aliado_id: null, categoria_id: null });
      expect((await calcular(ids['rio-bravo'], ids.avicultura, 'carrito')).porcentaje).toBe(2.5);
      expect((await calcular(ids['rio-bravo'], ids.avicultura, 'cotizacion')).porcentaje).toBe(3.5);
      // se quita de en medio para no alterar las pruebas siguientes
      await guardar({ ...res.body, activo: false }).expect(200);
    });

    it('siempre debe quedar una regla global activa', async () => {
      const global = (await reglas()).find((r) => r.alcance === 'global')!;
      const desactivar = await guardar({ ...global, activo: false }).expect(409);
      expect(desactivar.body).toMatchObject({ codigo: 'GLOBAL_REQUERIDA' });
      const cambiarAlcance = await guardar({
        id: global.id,
        alcance: 'operacion',
        tipoOperacion: 'carrito',
        porcentaje: 3,
        activo: true,
      }).expect(409);
      expect(cambiarAlcance.body.codigo).toBe('GLOBAL_REQUERIDA');
      // editar su porcentaje sí se puede (y se aplica a las ventas nuevas sin regla más específica)
      expect((await guardar({ ...global, porcentaje: 4 }).expect(200)).body.porcentaje).toBe(4);
      expect((await calcular(ids['granja-cundi'], ids.avicultura)).porcentaje).toBe(4);
      await guardar({ ...global, porcentaje: 3 }).expect(200);
      expect((await reglas()).find((r) => r.alcance === 'global')).toMatchObject({ activo: true, porcentaje: 3 });
    });

    it('las comisiones ya calculadas no cambian al editar las reglas', async () => {
      const antes = await sql(
        `SELECT codigo, porcentaje, valor FROM comisiones c JOIN pedidos p ON p.id = c.pedido_id ORDER BY codigo`,
      );
      const global = (await reglas()).find((r) => r.alcance === 'global')!;
      await guardar({ ...global, porcentaje: 10 }).expect(200);
      expect(
        await sql(
          `SELECT codigo, porcentaje, valor FROM comisiones c JOIN pedidos p ON p.id = c.pedido_id ORDER BY codigo`,
        ),
      ).toEqual(antes);
      await guardar({ ...global, porcentaje: 3 }).expect(200);
    });
  });

  // ───────────────────────── comisiones y liquidaciones (alcance) ─────────────────────────

  describe('comisiones y liquidaciones: filtro por tienda y por periodo', () => {
    it('el administrador filtra las comisiones por `aliadoId` (y por el nombre anterior `aliado`)', async () => {
      const todas = (await get('/comisiones?perPage=100').expect(200)).body;
      expect(todas.meta.total).toBe(10);
      const deOscar = (await get(`/comisiones?aliadoId=${ids.maquiagro}&perPage=100`).expect(200)).body;
      expect(deOscar.meta.total).toBe(2); // ZA-2026-0003 y ZA-2026-0010
      expect(deOscar.data.every((c: { aliadoId: string }) => c.aliadoId === ids.maquiagro)).toBe(true);
      expect((await get(`/comisiones?aliado=${ids.maquiagro}`).expect(200)).body.meta.total).toBe(2);
      expect((await get(`/comisiones?aliadoId=${ids.maquiagro}&estado=pagada`).expect(200)).body.meta.total).toBe(0);
      expect((await get('/comisiones?periodo=2026-09&perPage=100').expect(200)).body.meta.total).toBe(1);
      expect((await get('/comisiones?aliadoId=nada').expect(400)).body.detalles).toHaveProperty('aliadoId');
    });

    it('el vendedor ve siempre su tienda: un `aliadoId` ajeno se ignora', async () => {
      const propias = (await get('/comisiones?perPage=100', 'ricardo').expect(200)).body;
      expect(propias.meta.total).toBe(2);
      const conAjeno = (await get(`/comisiones?aliadoId=${ids.maquiagro}&perPage=100`, 'ricardo').expect(200)).body;
      expect(conAjeno.data.map((c: { id: string }) => c.id).sort()).toEqual(
        propias.data.map((c: { id: string }) => c.id).sort(),
      );
      const liquidaciones = (await get(`/liquidaciones?aliadoId=${ids['granja-cundi']}`, 'ricardo').expect(200)).body;
      expect(liquidaciones.map((l: { aliadoNombre: string }) => l.aliadoNombre)).toEqual(['Avícola San Isidro']);
    });

    it('`perPage` llega hasta 500 en /comisiones', async () => {
      const res = await get('/comisiones?perPage=500').expect(200);
      expect(res.body.meta).toMatchObject({ perPage: 500, total: 10, totalPages: 1 });
      const mucho = await get('/comisiones?perPage=501').expect(400);
      expect(mucho.body.detalles.perPage).toBe('Máximo 500 por página');
      expect((await get('/comisiones?perPage=0').expect(400)).body.detalles).toHaveProperty('perPage');
      expect((await get('/comisiones').expect(200)).body.meta.perPage).toBe(10);
    });

    it('/liquidaciones filtra por tienda, estado y periodo', async () => {
      const lista = async (consulta: string): Promise<{ aliadoNombre: string; periodo: string; estado: string }[]> =>
        (await get(`/liquidaciones${consulta}`).expect(200)).body;
      expect(await lista('')).toHaveLength(2);
      expect((await lista(`?aliadoId=${ids['granja-cundi']}`)).map((l) => [l.periodo, l.estado])).toEqual([
        ['2026-09', 'pagada'],
      ]);
      expect((await lista('?estado=abierta')).map((l) => l.aliadoNombre)).toEqual(['Avícola San Isidro']);
      expect((await lista('?periodo=2026-09')).map((l) => l.aliadoNombre)).toEqual(['Alimentos y Granja Cundi']);
      expect(await lista(`?aliadoId=${ids['granja-cundi']}&estado=abierta`)).toEqual([]);
      expect(await lista('?periodo=2027-01')).toEqual([]);
      expect((await get('/liquidaciones?periodo=2026-13').expect(400)).body.detalles).toHaveProperty('periodo');
      expect((await get(`/liquidaciones?aliado=${ids['granja-cundi']}`).expect(200)).body).toHaveLength(1);
    });
  });

  // ───────────────────────── pagar una liquidación ─────────────────────────

  describe('pagar una liquidación', () => {
    it('la liquidación y sus comisiones pasan a «pagada», y todo el sistema lo refleja', async () => {
      const [abierta] = (await get(`/liquidaciones?aliadoId=${ids['san-isidro']}&estado=abierta`).expect(200)).body as {
        id: string;
        totalComisiones: number;
      }[];
      expect(abierta).toMatchObject({
        periodo: '2026-10',
        numPedidos: 2,
        totalVentas: 2_864_000,
        totalComisiones: 85_920,
        netoAliado: 2_778_080,
        estado: 'abierta',
      });
      const incluidas = await sql<{ id: string; codigo: string }>(
        `SELECT c.id, p.codigo FROM comisiones c JOIN pedidos p ON p.id = c.pedido_id WHERE c.liquidacion_id = $1 ORDER BY p.codigo`,
        [abierta.id],
      );
      expect(incluidas.map((c) => c.codigo)).toEqual(['ZA-2026-0002', 'ZA-2026-0009']);
      const antes = (await http.get(`${API}/mi-tienda/resumen`).set(conToken('ricardo')).expect(200)).body.comisiones;
      expect(antes).toEqual({ pendiente: 0, porLiquidar: 85_920, pagada: 0 });

      const res = await http.patch(`${API}/admin/liquidaciones/${abierta.id}/pagar`).set(conToken('admin')).expect(200);
      expect(res.body).toMatchObject({
        id: abierta.id,
        aliadoId: ids['san-isidro'],
        aliadoNombre: 'Avícola San Isidro',
        periodo: '2026-10',
        totalComisiones: 85_920,
        estado: 'pagada',
      });
      expect(Date.parse(res.body.pagadaEn)).not.toBeNaN();
      expect(Date.now() - Date.parse(res.body.pagadaEn)).toBeLessThan(60_000);

      // sus comisiones, en la API y en el detalle del pedido
      const comisionesPagadas = (await get(`/comisiones?aliadoId=${ids['san-isidro']}&estado=pagada`).expect(200)).body
        .data as { pedidoCodigo: string }[];
      expect(comisionesPagadas.map((c) => c.pedidoCodigo).sort()).toEqual(['ZA-2026-0002', 'ZA-2026-0009']);
      expect((await get('/pedidos/ZA-2026-0002').expect(200)).body.comision).toMatchObject({
        estado: 'pagada',
        valor: 60_000,
      });
      expect(
        await cuenta(
          `SELECT count(*) AS n FROM comisiones WHERE aliado_id = $1 AND estado IN ('confirmada', 'ajustada', 'pendiente')`,
          [ids['san-isidro']],
        ),
      ).toBe(0);
      // el panel del vendedor y el del administrador
      expect((await http.get(`${API}/mi-tienda/resumen`).set(conToken('ricardo')).expect(200)).body.comisiones).toEqual(
        { pendiente: 0, porLiquidar: 0, pagada: 85_920 },
      );
      const resumen = (await get('/admin/resumen').expect(200)).body;
      expect(resumen.atencion).toMatchObject({
        comisionesPorLiquidar: { cantidad: 0, valor: 0 },
        liquidacionesPorPagar: 0,
      });
      expect(resumen.comisiones.porEstado.find((c: { estado: string }) => c.estado === 'pagada')).toMatchObject({
        cantidad: 3,
        valor: 216_780 + 60_000 + 25_920,
      });
      const reporte = (await get('/admin/reportes/comisiones').expect(200)).body;
      expect(reporte).toMatchObject({ porPagar: 0, pagado: 216_780 + 60_000 + 25_920, totalGenerado: 685_150 });
      expect((await get(`/liquidaciones?aliadoId=${ids['san-isidro']}`).expect(200)).body[0]).toMatchObject({
        estado: 'pagada',
        pagadaEn: res.body.pagadaEn,
      });
    });

    it('no se paga dos veces (YA_PAGADA), ni una que ya venía pagada, ni una que no existe', async () => {
      const pagadas = (await get('/liquidaciones?estado=pagada').expect(200)).body as { id: string }[];
      expect(pagadas).toHaveLength(2);
      for (const { id } of pagadas) {
        const res = await http.patch(`${API}/admin/liquidaciones/${id}/pagar`).set(conToken('admin')).expect(409);
        expect(res.body).toEqual({ codigo: 'YA_PAGADA', mensaje: 'Esta liquidación ya está pagada.' });
      }
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-existe']) {
        const res = await http.patch(`${API}/admin/liquidaciones/${id}/pagar`).set(conToken('admin')).expect(404);
        expect(res.body).toEqual({ codigo: 'LIQUIDACION_NO_ENCONTRADA', mensaje: 'No encontramos esa liquidación.' });
      }
    });

    it('dos pagos simultáneos de la misma liquidación: uno gana y el otro recibe YA_PAGADA', async () => {
      const [aliado] = await sql<{ id: string }>(`SELECT id FROM aliados WHERE slug = 'maquiagro'`);
      const [liquidacion] = await sql<{ id: string }>(
        `INSERT INTO liquidaciones (aliado_id, periodo, num_pedidos, total_ventas, total_comisiones, neto_aliado)
         VALUES ($1, '2026-11', 0, 0, 0, 0) RETURNING id`,
        [aliado.id],
      );
      const estados = await Promise.all(
        [1, 2, 3].map(
          async () =>
            (await http.patch(`${API}/admin/liquidaciones/${liquidacion.id}/pagar`).set(conToken('admin'))).status,
        ),
      );
      expect(estados.filter((e) => e === 200)).toHaveLength(1);
      expect(estados.filter((e) => e === 409)).toHaveLength(2);
    });
  });
});
