/**
 * Pruebas e2e de los EFECTOS de las membresías (contrato `docs/contrato-membresias.md`, §2 R7): visibilidad, prioridad,
 * insignia «Destacado» y límites en tiendas, productos, pedidos, profesionales y Experiencias. Las membresías se preparan
 * por SQL (el módulo `membresias` tiene sus propias pruebas); aquí solo se comprueba lo que cada módulo hace con ellas.
 * Corren contra una BASE DESECHABLE (ver `helpers/base-desechable.ts`), que arranca con `exigir_membresia = false`.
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
  crearUsuario,
  cuerpoEstablecimiento,
  cuerpoExperiencia,
  cuerpoSolicitud,
  idDeUsuario,
} from './helpers/experiencias.js';
import { crearPlan, darMembresia, exigirMembresia } from './helpers/membresias.js';
import { crearFicha } from './helpers/profesionales.js';

const base = await crearBaseDesechable('mefectos');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('[e2e] PostgreSQL no disponible: se omiten las pruebas de efectos de membresías.');
}

interface AliadoApi {
  slug: string;
  destacado: boolean;
}
interface ProductoApi {
  slug: string;
  aliado: { slug: string; destacado: boolean };
}
interface Pagina<T> {
  data: T[];
}

describe.skipIf(!base)('Efectos de las membresías (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const plan: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const sql = <T = Record<string, unknown>>(texto: string, parametros: unknown[] = []) =>
    consultar<T>(base!.pool, texto, parametros);

  const aliados = async (query = '') => (await http.get(`${API}/aliados${query}`).expect(200)).body as AliadoApi[];
  const productos = async (query = '') =>
    ((await http.get(`${API}/productos?perPage=100${query}`).expect(200)).body as Pagina<ProductoApi>).data;
  const slugsDeAliados = async (query = '') => (await aliados(query)).map((a) => a.slug);
  /** Deja SIN membresías a todos los usuarios (entre escenarios). */
  const sinMembresias = () => sql('DELETE FROM membresias');
  const vencer = (usuarioId: string) =>
    sql(`UPDATE membresias SET inicio_en = current_date - 40, vence_en = current_date - 10 WHERE usuario_id = $1`, [
      usuarioId,
    ]);

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    const pool = base!.pool;

    ids.ricardo = await idDeUsuario(pool, 'ricardo@san-isidro.demo.zuagroo.test');
    ids.patricia = await idDeUsuario(pool, 'patricia@la-esperanza.demo.zuagroo.test');
    ids.hernan = await idDeUsuario(pool, 'hernan@la-cuchilla.demo.zuagroo.test');
    ids.camila = await idDeUsuario(pool, 'camila@demo.zuagroo.test');
    ids.ana = await crearUsuario(pool, { nombre: 'Ana Rivera', email: 'ana@demo.zuagroo.test', rol: 'anfitrion' });
    ids.natalia = await crearUsuario(pool, {
      nombre: 'Natalia Prada',
      email: 'natalia@demo.zuagroo.test',
      rol: 'profesional',
    });
    for (const [clave, email] of [
      ['admin', 'admin@demo.zuagroo.test'],
      ['comprador', 'carlos@demo.zuagroo.test'],
      ['ricardo', 'ricardo@san-isidro.demo.zuagroo.test'],
      ['camila', 'camila@demo.zuagroo.test'],
      ['ana', 'ana@demo.zuagroo.test'],
    ] as const)
      tokens[clave] = await iniciarSesion(app, email);

    plan.premium = await crearPlan(pool, {
      codigo: 'premium',
      nombre: 'Premium',
      precio: 39_900,
      prioridad: 90,
      destacado: true,
    });
    plan.basico = await crearPlan(pool, { codigo: 'basico', nombre: 'Básico', precio: 29_900, prioridad: 50 });
    plan.esencial = await crearPlan(pool, { codigo: 'esencial', nombre: 'Esencial', precio: 19_900, prioridad: 10 });
    await exigirMembresia(pool, true);
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  // ───────────────────────────── tiendas y productos ─────────────────────────────

  describe('tiendas, productos y pedidos', () => {
    beforeEach(sinMembresias);

    it('sin membresía vigente la tienda no sale al público, pero su dueño y el admin sí la ven', async () => {
      expect(await slugsDeAliados()).toEqual([]);
      expect(await productos()).toEqual([]);
      const r = await http.get(`${API}/aliados/san-isidro`).expect(404);
      expect(r.body.codigo).toBe('ALIADO_NO_ENCONTRADO');
      await http.get(`${API}/aliados/san-isidro/productos`).expect(404);
      await http.get(`${API}/aliados/san-isidro/calificaciones`).expect(404);
      await http.get(`${API}/aliados/san-isidro`).set(conToken('ricardo')).expect(200);
      await http.get(`${API}/aliados/san-isidro`).set(conToken('admin')).expect(200);
    });

    it('con membresía vigente sale; vencida, deja de salir (también sus productos)', async () => {
      await darMembresia(base!.pool, ids.ricardo, plan.esencial);
      expect(await slugsDeAliados()).toEqual(['san-isidro']);
      await http.get(`${API}/aliados/san-isidro`).expect(200);
      expect((await productos()).length).toBeGreaterThan(0);
      for (const p of await productos()) expect(p.aliado.slug).toBe('san-isidro');

      await vencer(ids.ricardo);
      expect(await slugsDeAliados()).toEqual([]);
      expect(await productos()).toEqual([]);
      await http.get(`${API}/aliados/san-isidro`).expect(404);
    });

    it('el detalle de un producto de una tienda oculta es 404', async () => {
      await darMembresia(base!.pool, ids.ricardo, plan.esencial);
      const [{ slug }] = await sql<{ slug: string }>(
        `SELECT p.slug FROM productos p JOIN aliados a ON a.id = p.aliado_id WHERE a.slug = 'rio-bravo' AND p.activo LIMIT 1`,
      );
      const r = await http.get(`${API}/productos/${slug}`).expect(404);
      expect(r.body.codigo).toBe('PRODUCTO_NO_ENCONTRADO');
    });

    it('prioridad: el plan con más prioridad sale primero (tiendas y productos) y trae la insignia Destacado', async () => {
      await darMembresia(base!.pool, ids.ricardo, plan.premium);
      await darMembresia(base!.pool, ids.hernan, plan.basico);
      await darMembresia(base!.pool, ids.patricia, plan.esencial);
      const lista = await aliados();
      expect(lista.map((a) => a.slug)).toEqual(['san-isidro', 'la-cuchilla', 'la-esperanza']);
      expect(lista.map((a) => a.destacado)).toEqual([true, false, false]);

      const productosVisibles = await productos();
      expect(productosVisibles[0].aliado.slug).toBe('san-isidro');
      expect(productosVisibles[0].aliado.destacado).toBe(true);
      const ordenDeTiendas = [...new Set(productosVisibles.map((p) => p.aliado.slug))];
      expect(ordenDeTiendas).toEqual(['san-isidro', 'la-cuchilla', 'la-esperanza']); // 90, 50, 10
      expect(await slugsDeAliados('?destacados=true')).toContain('san-isidro');
    });

    it('un pedido con productos de una tienda oculta es 409 ALIADO_SIN_MEMBRESIA; con membresía se crea', async () => {
      const [datos] = await sql<{ aliadoId: string; productoId: string; unidadId: string; municipioId: string }>(
        `SELECT a.id AS "aliadoId", p.id AS "productoId", u.id AS "unidadId", c.municipio_id AS "municipioId"
           FROM aliados a
           JOIN productos p ON p.aliado_id = a.id AND p.activo
           JOIN producto_unidades u ON u.producto_id = p.id
           JOIN inventarios i ON i.producto_unidad_id = u.id AND i.cantidad > 5
           JOIN aliado_cobertura c ON c.aliado_id = a.id
          WHERE a.slug = 'rio-bravo' LIMIT 1`,
      );
      const cuerpo = {
        aliadoId: datos.aliadoId,
        municipioEntregaId: datos.municipioId,
        direccionEntrega: 'Finca El Roble, vereda Cimarronas',
        metodoPago: 'transferencia',
        items: [{ productoId: datos.productoId, unidadId: datos.unidadId, cantidad: 1 }],
      };
      const bloqueado = await http.post(`${API}/pedidos`).set(conToken('comprador')).send(cuerpo).expect(409);
      expect(bloqueado.body.codigo).toBe('ALIADO_SIN_MEMBRESIA');
      const cot = await http
        .post(`${API}/cotizaciones`)
        .set(conToken('comprador'))
        .send({ ...cuerpo, direccionEntrega: undefined })
        .expect(409);
      expect(cot.body.codigo).toBe('ALIADO_SIN_MEMBRESIA');

      const [{ usuarioId }] = await sql<{ usuarioId: string }>(
        `SELECT usuario_id AS "usuarioId" FROM aliados WHERE id = $1`,
        [datos.aliadoId],
      );
      await darMembresia(base!.pool, usuarioId, plan.esencial);
      await http.post(`${API}/pedidos`).set(conToken('comprador')).send(cuerpo).expect(201);
    });

    it('con el interruptor apagado todo vuelve a salir, sin prioridad ni insignia', async () => {
      await darMembresia(base!.pool, ids.ricardo, plan.premium);
      await exigirMembresia(base!.pool, false);
      try {
        const lista = await aliados();
        expect(lista.length).toBe(6); // las seis tiendas aprobadas; la pendiente no
        expect(lista.every((a) => a.destacado === false)).toBe(true);
        expect(lista[0].slug).not.toBe('san-isidro'); // sin prioridad manda la calificación
      } finally {
        await exigirMembresia(base!.pool, true);
      }
    });

    it('límite de publicaciones: no se agrega ni se reactiva un producto por encima del plan', async () => {
      const [{ n }] = await sql<{ n: number }>(
        `SELECT count(*)::int AS n FROM productos p JOIN aliados a ON a.id = p.aliado_id WHERE a.slug = 'san-isidro' AND p.activo`,
      );
      const limitado = await crearPlan(base!.pool, { codigo: 'limitado-tienda', limitePublicaciones: n });
      await darMembresia(base!.pool, ids.ricardo, limitado);
      const [{ id: categoriaId }] = await sql<{ id: string }>('SELECT id FROM categorias LIMIT 1');
      const producto = (activo: boolean) => ({
        nombre: `Producto de prueba ${activo ? 'activo' : 'oculto'}`,
        categoriaId,
        marca: 'San Isidro',
        descripcion: 'Producto de prueba.',
        grupoComparacion: '',
        activo,
        unidades: [
          {
            nombre: 'Unidad',
            abreviatura: 'Und',
            precio: 10_000,
            esPrincipal: true,
            cantidad: 10,
            umbralBajo: 2,
            preciosVolumen: [],
          },
        ],
      });

      const r = await http.post(`${API}/mi-tienda/productos`).set(conToken('ricardo')).send(producto(true)).expect(409);
      expect(r.body.codigo).toBe('LIMITE_MEMBRESIA');
      const oculto = await http
        .post(`${API}/mi-tienda/productos`)
        .set(conToken('ricardo'))
        .send(producto(false))
        .expect(201);
      const reactivar = await http
        .patch(`${API}/mi-tienda/productos/${oculto.body.id}`)
        .set(conToken('ricardo'))
        .send({ activo: true })
        .expect(409);
      expect(reactivar.body.codigo).toBe('LIMITE_MEMBRESIA');

      // Un plan más amplio la deja pasar
      const amplio = await crearPlan(base!.pool, { codigo: 'amplio-tienda', limitePublicaciones: n + 1 });
      await sql(`UPDATE membresias SET plan_id = $2 WHERE usuario_id = $1`, [ids.ricardo, amplio]);
      await http
        .patch(`${API}/mi-tienda/productos/${oculto.body.id}`)
        .set(conToken('ricardo'))
        .send({ activo: true })
        .expect(200);
    });
  });

  // ───────────────────────────── profesionales ─────────────────────────────

  describe('profesionales', () => {
    beforeAll(async () => {
      await crearFicha(base!.pool, ids.camila, { calificacion: 4.2, numCalificaciones: 10, atencion: ['Rionegro'] });
      await crearFicha(base!.pool, ids.natalia, { calificacion: 4.9, numCalificaciones: 50 });
    });
    beforeEach(sinMembresias);

    const directorio = async () =>
      (await http.get(`${API}/profesionales`).expect(200)).body as { id: string; nombre: string; destacado: boolean }[];

    it('solo salen en el directorio los profesionales con membresía vigente, con su prioridad y su insignia', async () => {
      expect(await directorio()).toEqual([]);
      await darMembresia(base!.pool, ids.camila, plan.premium); // prioridad 90 y destacado
      await darMembresia(base!.pool, ids.natalia, plan.esencial); // prioridad 10, mejor calificada
      const lista = await directorio();
      expect(lista.map((p) => p.nombre)).toEqual(['Camila Arboleda', 'Natalia Prada']);
      expect(lista.map((p) => p.destacado)).toEqual([true, false]);

      await vencer(ids.camila);
      expect((await directorio()).map((p) => p.nombre)).toEqual(['Natalia Prada']);
    });

    it('un profesional oculto no se puede contactar (404) y el admin ve que no está visible en el directorio', async () => {
      const [{ id }] = await sql<{ id: string }>('SELECT id FROM profesionales WHERE usuario_id = $1', [ids.camila]);
      const r = await http
        .post(`${API}/profesionales/${id}/contactos`)
        .set(conToken('comprador'))
        .send({ canal: 'telefono' })
        .expect(404);
      expect(r.body.codigo).toBe('PROFESIONAL_NO_ENCONTRADO');
      const visibleSegunAdmin = async () =>
        (
          (await http.get(`${API}/admin/profesionales?perPage=100`).set(conToken('admin')).expect(200)).body.data as {
            id: string;
            visibleEnDirectorio: boolean;
          }[]
        ).find((p) => p.id === id)!.visibleEnDirectorio;
      expect(await visibleSegunAdmin()).toBe(false);
      await darMembresia(base!.pool, ids.camila, plan.esencial);
      await http
        .post(`${API}/profesionales/${id}/contactos`)
        .set(conToken('comprador'))
        .send({ canal: 'telefono' })
        .expect(204);
      expect(await visibleSegunAdmin()).toBe(true);
    });

    it('límite de publicaciones: los servicios activos no pueden pasar el plan (bajar de plan no quita nada)', async () => {
      const [{ id: municipioId }] = await sql<{ id: string }>(`SELECT id FROM municipios WHERE nombre = 'Rionegro'`);
      const ficha = (servicios: number) => ({
        titulo: 'Zootecnista',
        especialidad: 'zootecnia',
        enfoques: ['Nutrición animal'],
        descripcion: 'Ayudo a granjas avícolas y ganaderas a bajar el costo de alimentación sin perder producción.',
        experienciaAnios: 9,
        municipioId,
        municipiosAtencionIds: [municipioId],
        tarifaConsulta: 90_000,
        telefono: '+57 315 555 0401',
        servicios: Array.from({ length: servicios }, (_, i) => ({
          nombre: `Servicio ${i + 1}`,
          descripcion: '',
          precio: 100_000,
          unidad: 'consulta',
        })),
        disponibilidad: {
          dias: ['lun', 'mar'],
          horaInicio: '08:00',
          horaFin: '17:00',
          recibeConsultas: true,
          modalidades: ['visita', 'virtual'],
        },
      });
      const guardar = (n: number) => http.put(`${API}/profesionales/mi-perfil`).set(conToken('camila')).send(ficha(n));
      const limitado = await crearPlan(base!.pool, { codigo: 'limitado-prof', limitePublicaciones: 2 });
      await darMembresia(base!.pool, ids.camila, limitado);
      const r = await guardar(3).expect(409);
      expect(r.body.codigo).toBe('LIMITE_MEMBRESIA');
      await guardar(2).expect(200);
      await guardar(1).expect(200);

      // Bajar de plan: tenía 3 activos con un plan amplio; con límite 2 puede guardar otra vez los 3 (no aumenta), no 4.
      const amplio = await crearPlan(base!.pool, { codigo: 'amplio-prof', limitePublicaciones: 5 });
      await sql(`UPDATE membresias SET plan_id = $2 WHERE usuario_id = $1`, [ids.camila, amplio]);
      await guardar(3).expect(200);
      await sql(`UPDATE membresias SET plan_id = $2 WHERE usuario_id = $1`, [ids.camila, limitado]);
      await guardar(3).expect(200);
      await guardar(4).expect(409);
    });
  });

  // ───────────────────────────── Experiencias ─────────────────────────────

  describe('Experiencias', () => {
    const est: Record<string, string> = {};
    const catalogo = async (query = '') =>
      (
        (await http.get(`${API}/experiencias/establecimientos${query}`).expect(200)).body as Pagina<{
          slug: string;
          destacado: boolean;
        }>
      ).data;

    beforeAll(async () => {
      est.ana = await crearEstablecimiento(base!.pool, {
        nombre: 'Finca de Ana',
        usuarioId: ids.ana,
        verificado: true,
        diasAtras: 20,
        municipio: 'Rionegro',
      });
      est.admin = await crearEstablecimiento(base!.pool, {
        nombre: 'Posada de Zu-Agroo',
        tipo: 'hospedaje_rural', // no exige bioseguridad
        verificado: true,
        diasAtras: 1,
        municipio: 'Medellín',
        bioseguridad: '',
      });
      await crearExperiencia(base!.pool, est.ana, { titulo: 'Recorrido de Ana', orden: 0 });
      await crearExperiencia(base!.pool, est.admin, { titulo: 'Noche en la posada', orden: 0 });
    });
    beforeEach(sinMembresias);

    it('el catálogo y el perfil solo muestran lo que tiene dueño con membresía vigente (lo sin dueño queda exento)', async () => {
      expect((await catalogo()).map((e) => e.slug)).toEqual(['posada-de-zu-agroo']);
      const r = await http.get(`${API}/experiencias/establecimientos/finca-de-ana`).expect(404);
      expect(r.body.codigo).toBe('ESTABLECIMIENTO_NO_ENCONTRADO');
      await http
        .post(`${API}/experiencias/establecimientos/finca-de-ana/solicitudes`)
        .send(cuerpoSolicitud())
        .expect(404);
      await http.post(`${API}/experiencias/establecimientos/finca-de-ana/eventos`).send({ tipo: 'vista' }).expect(404);
      await http.get(`${API}/experiencias/establecimientos/posada-de-zu-agroo`).expect(200);

      await darMembresia(base!.pool, ids.ana, plan.esencial);
      expect((await catalogo()).map((e) => e.slug).sort()).toEqual(['finca-de-ana', 'posada-de-zu-agroo']);
      await http.get(`${API}/experiencias/establecimientos/finca-de-ana`).expect(200);
    });

    it('prioridad e insignia: el plan del dueño ordena el catálogo, marca Destacado y alimenta el filtro', async () => {
      await darMembresia(base!.pool, ids.ana, plan.premium);
      const lista = await catalogo();
      expect(lista.map((e) => e.slug)).toEqual(['finca-de-ana', 'posada-de-zu-agroo']); // antes iba la posada (más reciente)
      expect(lista.map((e) => e.destacado)).toEqual([true, false]);
      expect((await catalogo('?destacado=true')).map((e) => e.slug)).toEqual(['finca-de-ana']);

      const admin = (await http.get(`${API}/admin/experiencias/establecimientos`).set(conToken('admin')).expect(200))
        .body.data as { slug: string; planVigente: string | null }[];
      expect(admin.find((e) => e.slug === 'finca-de-ana')!.planVigente).toBe('Premium');
      expect(admin.find((e) => e.slug === 'posada-de-zu-agroo')!.planVigente).toBeNull();
    });

    it('límite de publicaciones: no se agrega ni se muestra una experiencia por encima del plan, pero editar lo existente sí', async () => {
      const limitado = await crearPlan(base!.pool, { codigo: 'limitado-exp', limitePublicaciones: 1 });
      await darMembresia(base!.pool, ids.ana, limitado);
      const crear = (extra: Record<string, unknown>) =>
        http
          .post(`${API}/anfitrion/experiencias`)
          .set(conToken('ana'))
          .send(cuerpoExperiencia({ galeria: [], videoUrl: null, ...extra }));
      const r = await crear({ titulo: 'Segunda activa' }).expect(409);
      expect(r.body.codigo).toBe('LIMITE_MEMBRESIA');

      const oculta = await crear({ titulo: 'Oculta', activa: false }).expect(201);
      const mostrar = await http
        .patch(`${API}/anfitrion/experiencias/${oculta.body.id}`)
        .set(conToken('ana'))
        .send({ activa: true })
        .expect(409);
      expect(mostrar.body.codigo).toBe('LIMITE_MEMBRESIA');
      const edicion = await http
        .put(`${API}/anfitrion/experiencias/${oculta.body.id}`)
        .set(conToken('ana'))
        .send(cuerpoExperiencia({ titulo: 'Oculta editada', activa: true, galeria: [], videoUrl: null }))
        .expect(409);
      expect(edicion.body.codigo).toBe('LIMITE_MEMBRESIA'); // PUT con activa:true también cuenta como mostrarla

      // Una experiencia que ya estaba activa se puede seguir editando aunque el plan quede corto
      await sql(`UPDATE experiencias SET activa = true WHERE id = $1`, [oculta.body.id]);
      await http
        .put(`${API}/anfitrion/experiencias/${oculta.body.id}`)
        .set(conToken('ana'))
        .send(cuerpoExperiencia({ titulo: 'Ya estaba activa', activa: true, galeria: [], videoUrl: null }))
        .expect(200);
      await http.delete(`${API}/anfitrion/experiencias/${oculta.body.id}`).set(conToken('ana')).expect(204);
    });

    it('límites de fotos y video: la galería y el video no pasan lo que permite el plan', async () => {
      const sinVideo = await crearPlan(base!.pool, { codigo: 'una-foto', limiteFotos: 1, permiteVideo: false });
      await darMembresia(base!.pool, ids.ana, sinVideo);
      const [{ id: municipioId }] = await sql<{ id: string }>(`SELECT id FROM municipios WHERE nombre = 'Rionegro'`);
      const cuerpoEst = (galeria: string[]) => cuerpoEstablecimiento(municipioId, { galeria });

      const dos = await http
        .put(`${API}/anfitrion/establecimiento`)
        .set(conToken('ana'))
        .send(cuerpoEst(['https://a.co/1.jpg', 'https://a.co/2.jpg']))
        .expect(409);
      expect(dos.body.codigo).toBe('LIMITE_MEMBRESIA');
      expect(dos.body.detalles.galeria).toBeDefined();
      await http
        .put(`${API}/anfitrion/establecimiento`)
        .set(conToken('ana'))
        .send(cuerpoEst(['https://a.co/1.jpg']))
        .expect(200);

      const conVideo = await http
        .put(
          `${API}/anfitrion/experiencias/${(await sql<{ id: string }>('SELECT id FROM experiencias WHERE establecimiento_id = $1 LIMIT 1', [est.ana]))[0].id}`,
        )
        .set(conToken('ana'))
        .send(cuerpoExperiencia({ galeria: [], videoUrl: 'https://youtu.be/abc123' }))
        .expect(409);
      expect(conVideo.body.codigo).toBe('LIMITE_MEMBRESIA');
      expect(conVideo.body.detalles.videoUrl).toBeDefined();
    });

    it('sin membresía vigente o sin dueño no se restringe nada (el perfil ni siquiera se muestra)', async () => {
      const limitado = await crearPlan(base!.pool, { codigo: 'limitado-exp', limitePublicaciones: 1 });
      await darMembresia(base!.pool, ids.ana, limitado);
      await vencer(ids.ana);
      const r = await http
        .post(`${API}/anfitrion/experiencias`)
        .set(conToken('ana'))
        .send(cuerpoExperiencia({ titulo: 'Otra más', galeria: [], videoUrl: null }))
        .expect(201);
      const quitada = await http.delete(`${API}/anfitrion/experiencias/${r.body.id}`).set(conToken('ana'));
      expect(quitada.status, JSON.stringify(quitada.body)).toBe(204);

      // Establecimiento sin dueño: lo administra Zu-Agroo, sin límites
      const creada = await http
        .post(`${API}/admin/experiencias/establecimientos/${est.admin}/experiencias`)
        .set(conToken('admin'))
        .send(cuerpoExperiencia({ titulo: 'Sin límites' }))
        .expect(201);
      const quitadaAdmin = await http
        .delete(`${API}/admin/experiencias/experiencias/${creada.body.id}`)
        .set(conToken('admin'));
      expect(quitadaAdmin.status, JSON.stringify(quitadaAdmin.body)).toBe(204);
    });
  });
});
