/**
 * Pruebas e2e de Transporte y logística: directorio y perfil públicos, solicitudes de flete sin cuenta (con su límite por IP),
 * panel del transportador (`/transportador/*`), administración (`/admin/transporte/*`), efectos de la membresía y registro con
 * `rol: 'transportador'`. Escriben datos, así que corren contra una BASE DESECHABLE (ver `helpers/base-desechable.ts`).
 * Contrato: docs/contrato-transporte.md.
 *
 *   docker compose up -d && npx vitest run --config ./vitest.config.e2e.ts test/transporte.e2e-spec.ts
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { vi } from 'vitest';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';
import { crearPlan, darMembresia, exigirMembresia } from './helpers/membresias.js';
import { cambiarRol, consultar, crearUsuario, idDeMunicipio, idDeUsuario } from './helpers/profesionales.js';

const base = await crearBaseDesechable('transporte');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de transporte.\n');
}

const ANTIOQUIA = '4ab273b4-ae5f-56a2-add6-544657ae311a';
const CUNDINAMARCA = 'bb06d059-d15c-5f26-86bd-f70e076eff18';
const SANTANDER = '0db7ec8c-0f28-5079-9bec-a71bc36f8a15';
const NO_EXISTE = '00000000-0000-4000-8000-000000000000';

const CLAVES_RESUMEN = [
  'id',
  'slug',
  'nombre',
  'foto',
  'vehiculo',
  'capacidadKg',
  'municipioBaseId',
  'municipioBase',
  'departamentoBase',
  'zonas',
  'telefono',
  'whatsapp',
  'verificado',
  'destacado',
];
const CLAVES_DETALLE = [...CLAVES_RESUMEN, 'descripcion', 'vehiculoDetalle', 'verificadoEn', 'miembroDesde'];
const CLAVES_GESTION = [
  ...CLAVES_DETALLE,
  'placa',
  'activo',
  'estado',
  'completitud',
  'planVigente',
  'solicitudesNuevas',
  'solicitudesTotal',
  'propietario',
];
const CLAVES_SOLICITUD = [
  'id',
  'transportadorId',
  'transportador',
  'transportadorSlug',
  'nombre',
  'telefono',
  'origenMunicipioId',
  'origen',
  'destinoMunicipioId',
  'destino',
  'fecha',
  'tipoCarga',
  'pesoKg',
  'notas',
  'estado',
  'notaInterna',
  'creadaEn',
  'atendidaEn',
];

interface Zona {
  departamentoId: string;
  departamento: string;
  municipioId: string | null;
  municipio: string | null;
}
interface Gestion {
  id: string;
  slug: string;
  nombre: string;
  vehiculo: string | null;
  capacidadKg: number | null;
  whatsapp: string | null;
  telefono: string | null;
  placa: string | null;
  activo: boolean;
  verificado: boolean;
  verificadoEn: string | null;
  destacado: boolean;
  estado: string;
  completitud: { completo: boolean; faltantes: string[] };
  zonas: Zona[];
  planVigente: string | null;
  solicitudesNuevas: number;
  solicitudesTotal: number;
  propietario: { id: string; email: string };
}
interface Solicitud {
  id: string;
  estado: string;
  nombre: string;
  origen: string;
  destino: string;
  fecha: string;
  notaInterna: string;
  atendidaEn: string | null;
  transportadorSlug: string;
}
interface Pagina<T> {
  data: T[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
}

/** Día de Colombia más `dias` (`AAAA-MM-DD`). */
const dia = (dias: number): string => {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const [a, m, d] = hoy.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
};

describe.skipIf(!base)('Transporte (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const mun: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const sql = <T = Record<string, unknown>>(texto: string, parametros: unknown[] = []) =>
    consultar<T>(base!.pool, texto, parametros);
  const cuenta = async (texto: string, parametros: unknown[] = []): Promise<number> =>
    Number((await sql<{ n: string }>(texto, parametros))[0].n);

  const directorio = async (query = '') =>
    (await http.get(`${API}/transporte/transportadores${query}`).expect(200)).body as Pagina<Gestion>;
  const slugs = async (query = '') => (await directorio(query)).data.map((t) => t.slug);
  const miPerfil = async (quien: string) =>
    (await http.get(`${API}/transportador/perfil`).set(conToken(quien)).expect(200)).body as Gestion;

  /** Perfil completo (lo que se puede mostrar). */
  const perfil = (cambios: Record<string, unknown> = {}) => ({
    nombre: 'Transportes Agudelo',
    vehiculo: 'camion_pequeno',
    vehiculoDetalle: 'Chevrolet NHR con furgón',
    capacidadKg: 3500,
    placa: 'TZK482',
    municipioBaseId: mun['Medellín'],
    zonas: [
      { departamentoId: ANTIOQUIA, municipioId: mun['Rionegro'] },
      { departamentoId: ANTIOQUIA, municipioId: mun['Medellín'] },
      { departamentoId: SANTANDER, municipioId: null },
    ],
    telefono: '+57 314 555 0301',
    whatsapp: '314 555 0301',
    foto: 'https://fotos.example.com/nhr.jpg',
    descripcion: 'Fletes de concentrado, cosecha y aves en guacales en Antioquia y Santander.',
    ...cambios,
  });

  const solicitud = (cambios: Record<string, unknown> = {}) => ({
    nombre: 'Luz Marina Gómez',
    telefono: '310 555 0142',
    origenMunicipioId: mun['Rionegro'],
    destinoMunicipioId: mun['Medellín'],
    fecha: dia(2),
    tipoCarga: 'cosecha',
    pesoKg: 1200,
    notas: '40 canastillas de mora.',
    aceptaDatos: true,
    ...cambios,
  });

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    const pool = base!.pool;
    for (const m of ['Medellín', 'Rionegro', 'Santa Rosa de Osos', 'Bucaramanga', 'San Gil', 'Zipaquirá'])
      mun[m] = await idDeMunicipio(pool, m);
    ids.wilmer = await idDeUsuario(pool, 'wilmer@demo.zuagroo.test');
    ids.rosa = await crearUsuario(pool, {
      nombre: 'Rosa Pérez',
      email: 'rosa.transporte@demo.zuagroo.test',
      rol: 'transportador',
      municipio: 'Zipaquirá',
      telefono: '317 555 0909',
    });
    ids.ex = await crearUsuario(pool, { nombre: 'Ex Transportador', email: 'ex.transporte@demo.zuagroo.test', rol: 'transportador' });
    for (const [quien, email] of [
      ['admin', 'admin@demo.zuagroo.test'],
      ['wilmer', 'wilmer@demo.zuagroo.test'],
      ['carlos', 'carlos@demo.zuagroo.test'],
      ['rosa', 'rosa.transporte@demo.zuagroo.test'],
      ['ex', 'ex.transporte@demo.zuagroo.test'],
    ] as const)
      tokens[quien] = await iniciarSesion(app, email);
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  // ───────────────────────── panel del transportador ─────────────────────────

  describe('panel del transportador', () => {
    it('GET /transportador/perfil crea el perfil vacío una sola vez, con su municipio, teléfono y WhatsApp', async () => {
      const [a, b] = await Promise.all([miPerfil('wilmer'), miPerfil('wilmer')]);
      expect(a.id).toBe(b.id);
      expect(await cuenta('SELECT count(*) AS n FROM transportadores WHERE usuario_id = $1', [ids.wilmer])).toBe(1);
      expect(Object.keys(a).sort()).toEqual([...CLAVES_GESTION].sort());
      expect(a).toMatchObject({
        nombre: 'Transportes Agudelo', // `usuarios.finca` del juego pequeño
        slug: 'transportes-agudelo',
        estado: 'incompleto',
        activo: true,
        verificado: false,
        whatsapp: '573145550301',
        telefono: '+57 314 555 0301',
        zonas: [],
        propietario: { id: ids.wilmer, email: 'wilmer@demo.zuagroo.test' },
      });
      expect(a.completitud).toEqual({ completo: false, faltantes: ['vehiculo', 'capacidadKg', 'zonas', 'descripcion'] });
    });

    it('sin `finca` el nombre es «Transportes {nombre}»', async () => {
      const r = await miPerfil('rosa');
      expect(r).toMatchObject({ nombre: 'Transportes Rosa Pérez', slug: 'transportes-rosa-perez', whatsapp: '573175550909' });
    });

    it('PUT /transportador/perfil valida cada campo y cada zona por su índice', async () => {
      const r = await http
        .put(`${API}/transportador/perfil`)
        .set(conToken('wilmer'))
        .send(
          perfil({
            nombre: 'AB',
            vehiculo: 'avion',
            capacidadKg: 10,
            whatsapp: '604 555 0000',
            foto: 'javascript:alert(1)',
            municipioBaseId: NO_EXISTE,
          }),
        )
        .expect(400);
      expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(r.body.detalles).sort()).toEqual(['capacidadKg', 'foto', 'municipioBaseId', 'nombre', 'vehiculo', 'whatsapp']);
      const z = await http
        .put(`${API}/transportador/perfil`)
        .set(conToken('wilmer'))
        .send(
          perfil({
            zonas: [
              { departamentoId: SANTANDER, municipioId: mun['Rionegro'] },
              { departamentoId: NO_EXISTE, municipioId: null },
            ],
          }),
        )
        .expect(400);
      expect(z.body.detalles).toEqual({
        'zonas.0': 'Ese municipio no pertenece al departamento',
        'zonas.1': 'No encontramos ese departamento',
      });
      const tipo = await http.put(`${API}/transportador/perfil`).set(conToken('wilmer')).send(perfil({ capacidadKg: '3500' })).expect(400);
      expect(tipo.body.detalles).toEqual({ capacidadKg: 'Debe ser un número entero' });
    });

    it('guarda el perfil completo: depura las zonas, ignora verificado/activo/slug y queda visible', async () => {
      const r = await http
        .put(`${API}/transportador/perfil`)
        .set(conToken('wilmer'))
        .send({
          ...perfil({
            zonas: [
              { departamentoId: ANTIOQUIA, municipioId: mun['Rionegro'] },
              { departamentoId: ANTIOQUIA, municipioId: mun['Rionegro'] },
              { departamentoId: SANTANDER, municipioId: mun['San Gil'] },
              { departamentoId: SANTANDER, municipioId: null },
              { departamentoId: ANTIOQUIA, municipioId: mun['Medellín'] },
            ],
          }),
          verificado: true,
          activo: false,
          slug: 'otro',
        })
        .expect(200);
      const g = r.body as Gestion;
      expect(g).toMatchObject({ estado: 'visible', verificado: false, activo: true, slug: 'transportes-agudelo', placa: 'TZK482' });
      expect(g.completitud).toEqual({ completo: true, faltantes: [] });
      expect(g.zonas).toEqual([
        { departamentoId: ANTIOQUIA, departamento: 'Antioquia', municipioId: mun['Medellín'], municipio: 'Medellín' },
        { departamentoId: ANTIOQUIA, departamento: 'Antioquia', municipioId: mun['Rionegro'], municipio: 'Rionegro' },
        { departamentoId: SANTANDER, departamento: 'Santander', municipioId: null, municipio: null },
      ]);
      expect(await cuenta('SELECT count(*) AS n FROM transportador_zonas WHERE transportador_id = $1', [g.id])).toBe(3);
      // Renombrar no cambia el slug.
      const otra = await http.put(`${API}/transportador/perfil`).set(conToken('wilmer')).send(perfil({ nombre: 'Agudelo Fletes' })).expect(200);
      expect(otra.body.slug).toBe('transportes-agudelo');
      await http.put(`${API}/transportador/perfil`).set(conToken('wilmer')).send(perfil()).expect(200);
      ids.agudelo = g.id;
    });

    it('un perfil incompleto también se guarda (y deja de salir en el directorio)', async () => {
      const r = await http
        .put(`${API}/transportador/perfil`)
        .set(conToken('rosa'))
        .send(perfil({ nombre: 'Fletes Rosa', zonas: [], vehiculo: null, telefono: null, whatsapp: null }))
        .expect(200);
      expect(r.body).toMatchObject({ estado: 'incompleto', nombre: 'Fletes Rosa' });
      expect(r.body.completitud.faltantes).toEqual(['vehiculo', 'zonas', 'contacto']);
      ids.rosaPerfil = r.body.id;
    });

    it('otro rol recibe 403 SIN_PERMISO; quitar el rol en la base o desactivar la cuenta corta el acceso con el token vigente', async () => {
      expect((await http.get(`${API}/transportador/perfil`).set(conToken('carlos')).expect(403)).body.codigo).toBe('SIN_PERMISO');
      await miPerfil('ex');
      await cambiarRol(base!.pool, ids.ex, 'comprador');
      const r = await http.get(`${API}/transportador/perfil`).set(conToken('ex')).expect(403);
      expect(r.body).toMatchObject({ codigo: 'SIN_PERMISO', mensaje: 'Esta sección es solo para transportadores.' });
      await cambiarRol(base!.pool, ids.ex, 'transportador');
      await sql('UPDATE usuarios SET activo = false WHERE id = $1', [ids.ex]);
      expect((await http.get(`${API}/transportador/solicitudes`).set(conToken('ex')).expect(403)).body.codigo).toBe('USUARIO_INACTIVO');
      await sql('UPDATE usuarios SET activo = true WHERE id = $1', [ids.ex]);
      expect((await http.get(`${API}/transportador/perfil`).expect(401)).body.codigo).toBe('NO_AUTENTICADO');
    });
  });

  // ───────────────────────── directorio y perfil público ─────────────────────────

  describe('directorio público', () => {
    it('solo lista los visibles, con la forma del contrato (sin placa, dueño ni estado)', async () => {
      const r = await directorio();
      expect(r.meta).toEqual({ page: 1, perPage: 12, total: 1, totalPages: 1 });
      expect(r.data.map((t) => t.slug)).toEqual(['transportes-agudelo']);
      expect(Object.keys(r.data[0]).sort()).toEqual([...CLAVES_RESUMEN].sort());
    });

    it('filtra por departamento, por municipio (zona puntual o departamento completo), vehículo y capacidad', async () => {
      expect(await slugs(`?departamentoId=${ANTIOQUIA}`)).toEqual(['transportes-agudelo']);
      expect(await slugs(`?departamentoId=${CUNDINAMARCA}`)).toEqual([]);
      expect(await slugs(`?municipioId=${mun['Rionegro']}`)).toEqual(['transportes-agudelo']);
      expect(await slugs(`?municipioId=${mun['Santa Rosa de Osos']}`)).toEqual([]); // Antioquia, pero no es zona suya
      expect(await slugs(`?municipioId=${mun['Bucaramanga']}`)).toEqual(['transportes-agudelo']); // Santander completo
      expect(await slugs('?vehiculo=camion_pequeno')).toEqual(['transportes-agudelo']);
      expect(await slugs('?vehiculo=tractomula')).toEqual([]);
      expect(await slugs('?capacidadMinKg=3500')).toEqual(['transportes-agudelo']);
      expect(await slugs('?capacidadMinKg=3501')).toEqual([]);
      expect(await slugs('?vehiculo=&departamentoId=')).toEqual(['transportes-agudelo']);
    });

    it('rechaza filtros fuera del vocabulario o mal formados', async () => {
      for (const q of ['?vehiculo=avion', '?municipioId=abc', '?capacidadMinKg=0', '?perPage=51']) {
        const r = await http.get(`${API}/transporte/transportadores${q}`).expect(400);
        expect(r.body.codigo, q).toBe('VALIDACION_FALLIDA');
      }
    });

    it('el perfil público trae el detalle; uno que no es visible es 404 sin revelar que existe', async () => {
      const r = await http.get(`${API}/transporte/transportadores/transportes-agudelo`).expect(200);
      expect(Object.keys(r.body).sort()).toEqual([...CLAVES_DETALLE].sort());
      expect(r.body).toMatchObject({ vehiculoDetalle: 'Chevrolet NHR con furgón', municipioBase: 'Medellín', departamentoBase: 'Antioquia' });
      for (const slug of ['transportes-rosa-perez', 'no-existe']) {
        const n = await http.get(`${API}/transporte/transportadores/${slug}`).expect(404);
        expect(n.body.codigo, slug).toBe('TRANSPORTADOR_NO_ENCONTRADO');
      }
    });

    it('la cuenta desactivada o sin el rol saca al transportador del directorio', async () => {
      await sql('UPDATE usuarios SET activo = false WHERE id = $1', [ids.wilmer]);
      expect(await slugs()).toEqual([]);
      await sql('UPDATE usuarios SET activo = true WHERE id = $1', [ids.wilmer]);
      await cambiarRol(base!.pool, ids.wilmer, 'comprador');
      expect(await slugs()).toEqual([]);
      await cambiarRol(base!.pool, ids.wilmer, 'transportador');
      expect(await slugs()).toEqual(['transportes-agudelo']);
    });

    it('con la membresía exigida solo sale quien la tiene vigente; el plan da prioridad e insignia', async () => {
      // Rosa completa su perfil para competir en el directorio.
      await http
        .put(`${API}/transportador/perfil`)
        .set(conToken('rosa'))
        .send(perfil({ nombre: 'Fletes Rosa', municipioBaseId: mun['Zipaquirá'], vehiculo: 'turbo', capacidadKg: 4500 }))
        .expect(200);
      expect(await slugs()).toEqual(['transportes-rosa-perez', 'transportes-agudelo']); // por nombre: «Fletes Rosa» antes (el slug no cambia al renombrar)
      await exigirMembresia(base!.pool, true);
      try {
        expect(await slugs()).toEqual([]);
        expect((await miPerfil('wilmer')).estado).toBe('sin_membresia');
        const esencial = await crearPlan(base!.pool, { codigo: 'esencial-t', prioridad: 10 });
        const premium = await crearPlan(base!.pool, { codigo: 'premium-t', nombre: 'Premium', prioridad: 90, destacado: true });
        await darMembresia(base!.pool, ids.rosa, esencial);
        await darMembresia(base!.pool, ids.wilmer, premium);
        const r = await directorio();
        expect(r.data.map((t) => [t.slug, t.destacado])).toEqual([
          ['transportes-agudelo', true],
          ['transportes-rosa-perez', false],
        ]);
        expect(await miPerfil('wilmer')).toMatchObject({ estado: 'visible', planVigente: 'Premium', destacado: true });
      } finally {
        await exigirMembresia(base!.pool, false);
      }
    });
  });

  // ───────────────────────── solicitudes de flete ─────────────────────────

  describe('solicitudes de flete sin cuenta', () => {
    it('201 sin cuerpo; se guarda con la autorización de datos y en estado nueva', async () => {
      const r = await http.post(`${API}/transporte/transportadores/transportes-agudelo/solicitudes`).send(solicitud()).expect(201);
      expect(r.body).toEqual({});
      const [fila] = await sql<{ acepta_datos: boolean; estado: string; fecha: string; peso_kg: number }>(
        `SELECT acepta_datos, estado, to_char(fecha, 'YYYY-MM-DD') AS fecha, peso_kg FROM flete_solicitudes WHERE transportador_id = $1`,
        [ids.agudelo],
      );
      expect(fila).toEqual({ acepta_datos: true, estado: 'nueva', fecha: dia(2), peso_kg: 1200 });
      // El peso y las notas son opcionales.
      await http
        .post(`${API}/transporte/transportadores/transportes-agudelo/solicitudes`)
        .send(solicitud({ nombre: 'Jairo Zapata', pesoKg: null, notas: undefined, tipoCarga: 'animales_vivos' }))
        .expect(201);
    });

    it('valida cada campo y exige la autorización de datos', async () => {
      const r = await http
        .post(`${API}/transporte/transportadores/transportes-agudelo/solicitudes`)
        .send(solicitud({ nombre: 'L', telefono: 'abc', fecha: dia(-1), tipoCarga: 'cohetes', pesoKg: 0, aceptaDatos: false }))
        .expect(400);
      expect(Object.keys(r.body.detalles).sort()).toEqual(['aceptaDatos', 'fecha', 'nombre', 'pesoKg', 'telefono', 'tipoCarga']);
      const m = await http
        .post(`${API}/transporte/transportadores/transportes-agudelo/solicitudes`)
        .send(solicitud({ origenMunicipioId: NO_EXISTE, destinoMunicipioId: 'x' }))
        .expect(400);
      expect(m.body.detalles).toEqual({
        origenMunicipioId: 'No encontramos ese municipio de origen',
        destinoMunicipioId: 'Elige el municipio de destino',
      });
      const sinConsentimiento = await http
        .post(`${API}/transporte/transportadores/transportes-agudelo/solicitudes`)
        .send({ ...solicitud(), aceptaDatos: undefined })
        .expect(400);
      expect(sinConsentimiento.body.detalles).toHaveProperty('aceptaDatos');
    });

    it('a un transportador que no es visible le responde 404', async () => {
      await sql('UPDATE transportadores SET activo = false WHERE id = $1', [ids.rosaPerfil]);
      const r = await http.post(`${API}/transporte/transportadores/transportes-rosa-perez/solicitudes`).send(solicitud()).expect(404);
      expect(r.body.codigo).toBe('TRANSPORTADOR_NO_ENCONTRADO');
      await sql('UPDATE transportadores SET activo = true WHERE id = $1', [ids.rosaPerfil]);
      await http.post(`${API}/transporte/transportadores/transportes-rosa-perez/solicitudes`).send(solicitud({ nombre: 'Para Rosa' })).expect(201);
    });
  });

  describe('bandeja del transportador', () => {
    it('lista solo las suyas, las más nuevas primero, con la forma del contrato y filtro por estado', async () => {
      const r = (await http.get(`${API}/transportador/solicitudes`).set(conToken('wilmer')).expect(200)).body as Pagina<Solicitud>;
      expect(r.meta.total).toBe(2);
      expect(r.data.map((s) => s.nombre)).toEqual(['Jairo Zapata', 'Luz Marina Gómez']);
      expect(Object.keys(r.data[0]).sort()).toEqual([...CLAVES_SOLICITUD].sort());
      expect(r.data[1]).toMatchObject({ origen: 'Rionegro, Antioquia', destino: 'Medellín, Antioquia', fecha: dia(2) });
      const deRosa = (await http.get(`${API}/transportador/solicitudes`).set(conToken('rosa')).expect(200)).body as Pagina<Solicitud>;
      expect(deRosa.data.map((s) => s.nombre)).toEqual(['Para Rosa']);
      ids.solicitudRosa = deRosa.data[0].id;
      ids.solicitud = r.data[1].id;
      expect((await http.get(`${API}/transportador/solicitudes?estado=atendida`).set(conToken('wilmer')).expect(200)).body.meta.total).toBe(0);
      expect((await http.get(`${API}/transportador/solicitudes?estado=otra`).set(conToken('wilmer')).expect(400)).body.codigo).toBe(
        'VALIDACION_FALLIDA',
      );
    });

    it('PATCH cambia el estado (fija y limpia atendidaEn) y la nota interna; el perfil cuenta las nuevas', async () => {
      const url = `${API}/transportador/solicitudes/${ids.solicitud}`;
      const a = (await http.patch(url).set(conToken('wilmer')).send({ estado: 'atendida' }).expect(200)).body as Solicitud;
      expect(a.estado).toBe('atendida');
      expect(a.atendidaEn).toEqual(expect.any(String));
      const d = (await http.patch(url).set(conToken('wilmer')).send({ estado: 'descartada', notaInterna: '  Sin cupo  ' }).expect(200))
        .body as Solicitud;
      expect(d).toMatchObject({ estado: 'descartada', notaInterna: 'Sin cupo', atendidaEn: a.atendidaEn });
      const n = (await http.patch(url).set(conToken('wilmer')).send({ estado: 'nueva' }).expect(200)).body as Solicitud;
      expect(n).toMatchObject({ estado: 'nueva', atendidaEn: null, notaInterna: 'Sin cupo' });
      await http.patch(url).set(conToken('wilmer')).send({ estado: 'atendida' }).expect(200);
      expect(await miPerfil('wilmer')).toMatchObject({ solicitudesNuevas: 1, solicitudesTotal: 2 });
    });

    it('SIN_CAMBIOS sin campos, tope de la nota y 404 para la de otro transportador o un id inválido', async () => {
      const url = `${API}/transportador/solicitudes/${ids.solicitud}`;
      expect((await http.patch(url).set(conToken('wilmer')).send({}).expect(400)).body.codigo).toBe('SIN_CAMBIOS');
      expect((await http.patch(url).set(conToken('wilmer')).send({ notaInterna: 'x'.repeat(501) }).expect(400)).body.detalles).toEqual({
        notaInterna: 'Máximo 500 caracteres',
      });
      for (const id of [ids.solicitudRosa, NO_EXISTE, 'abc']) {
        const r = await http.patch(`${API}/transportador/solicitudes/${id}`).set(conToken('wilmer')).send({ estado: 'atendida' }).expect(404);
        expect(r.body.codigo, id).toBe('SOLICITUD_NO_ENCONTRADA');
      }
    });
  });

  // ───────────────────────── administración ─────────────────────────

  describe('administración', () => {
    it('solo el admin entra', async () => {
      for (const quien of ['wilmer', 'carlos'])
        expect((await http.get(`${API}/admin/transporte/transportadores`).set(conToken(quien)).expect(403)).body.codigo).toBe('SIN_PERMISO');
    });

    it('lista todos con su estado derivado, primero los completos sin verificar, y filtra', async () => {
      const r = (await http.get(`${API}/admin/transporte/transportadores?perPage=100`).set(conToken('admin')).expect(200)).body as Pagina<Gestion>;
      expect(r.data.map((t) => t.nombre)).toEqual(['Fletes Rosa', 'Transportes Agudelo', 'Transportes Ex Transportador']);
      expect(Object.keys(r.data[0]).sort()).toEqual([...CLAVES_GESTION].sort());
      expect(r.data.map((t) => t.estado)).toEqual(['visible', 'visible', 'incompleto']);
      const q = async (query: string) =>
        ((await http.get(`${API}/admin/transporte/transportadores${query}`).set(conToken('admin')).expect(200)).body as Pagina<Gestion>).data.map(
          (t) => t.nombre,
        );
      expect(await q('?estado=incompleto')).toEqual(['Transportes Ex Transportador']);
      expect(await q('?q=wilmer')).toEqual(['Transportes Agudelo']);
      expect(await q('?q=zipaquira')).toEqual(['Fletes Rosa']);
      expect(await q('?verificado=true')).toEqual([]);
      expect(await q('?activo=false')).toEqual([]);
    });

    it('verificar exige el perfil completo; verificar y desactivar cambian el directorio', async () => {
      const ex = await miPerfil('ex');
      const inc = await http.patch(`${API}/admin/transporte/transportadores/${ex.id}`).set(conToken('admin')).send({ verificado: true }).expect(409);
      expect(inc.body.codigo).toBe('PERFIL_INCOMPLETO');
      expect(Object.keys(inc.body.detalles)).toEqual(['vehiculo', 'capacidadKg', 'zonas', 'descripcion']);

      const v = (await http
        .patch(`${API}/admin/transporte/transportadores/${ids.agudelo}`)
        .set(conToken('admin'))
        .send({ verificado: true })
        .expect(200)).body as Gestion;
      expect(v).toMatchObject({ verificado: true, verificadoEn: expect.any(String) });
      expect((await directorio()).data.find((t) => t.slug === 'transportes-agudelo')?.verificado).toBe(true);

      const off = (await http
        .patch(`${API}/admin/transporte/transportadores/${ids.agudelo}`)
        .set(conToken('admin'))
        .send({ activo: false })
        .expect(200)).body as Gestion;
      expect(off).toMatchObject({ activo: false, estado: 'desactivado', verificado: true });
      expect(await slugs()).toEqual(['transportes-rosa-perez']);
      expect((await miPerfil('wilmer')).estado).toBe('desactivado');
      await http.patch(`${API}/admin/transporte/transportadores/${ids.agudelo}`).set(conToken('admin')).send({ activo: true }).expect(200);

      const quitar = (await http
        .patch(`${API}/admin/transporte/transportadores/${ids.agudelo}`)
        .set(conToken('admin'))
        .send({ verificado: false })
        .expect(200)).body as Gestion;
      expect(quitar).toMatchObject({ verificado: false, verificadoEn: null });
    });

    it('SIN_CAMBIOS, 404 y validación del cuerpo', async () => {
      const url = `${API}/admin/transporte/transportadores/${ids.agudelo}`;
      expect((await http.patch(url).set(conToken('admin')).send({}).expect(400)).body.codigo).toBe('SIN_CAMBIOS');
      expect((await http.patch(url).set(conToken('admin')).send({ activo: 'no' }).expect(400)).body.codigo).toBe('VALIDACION_FALLIDA');
      for (const id of [NO_EXISTE, 'abc'])
        expect(
          (await http.patch(`${API}/admin/transporte/transportadores/${id}`).set(conToken('admin')).send({ activo: true }).expect(404)).body
            .codigo,
        ).toBe('TRANSPORTADOR_NO_ENCONTRADO');
    });

    it('ve todas las solicitudes (solo lectura) y filtra por transportador y estado', async () => {
      const todas = (await http.get(`${API}/admin/transporte/solicitudes`).set(conToken('admin')).expect(200)).body as Pagina<Solicitud>;
      expect(todas.meta.total).toBe(3);
      const deRosa = (await http
        .get(`${API}/admin/transporte/solicitudes?transportadorId=${ids.rosaPerfil}`)
        .set(conToken('admin'))
        .expect(200)).body as Pagina<Solicitud>;
      expect(deRosa.data.map((s) => s.transportadorSlug)).toEqual(['transportes-rosa-perez']);
      expect((await http.get(`${API}/admin/transporte/solicitudes?estado=atendida`).set(conToken('admin')).expect(200)).body.meta.total).toBe(1);
      expect((await http.get(`${API}/admin/transporte/solicitudes`).set(conToken('wilmer')).expect(403)).body.codigo).toBe('SIN_PERMISO');
    });
  });

  // ───────────────────────── registro ─────────────────────────

  describe('registro con rol transportador', () => {
    it('crea la cuenta con el rol y su panel arma el perfil con el nombre del negocio', async () => {
      const r = await http
        .post(`${API}/auth/register`)
        .send({
          nombre: 'Nelson Ríos',
          email: 'nelson.fletes@correo.test',
          telefono: '301 555 1234',
          password: 'clave-segura-1',
          rol: 'transportador',
          municipioId: mun['San Gil'],
          finca: 'Fletes del Fonce',
        })
        .expect(201);
      expect(r.body.usuario.roles).toEqual(['transportador']);
      const p = (await http.get(`${API}/transportador/perfil`).set({ Authorization: `Bearer ${r.body.accessToken}` }).expect(200)).body as Gestion;
      expect(p).toMatchObject({ nombre: 'Fletes del Fonce', slug: 'fletes-del-fonce', estado: 'incompleto', whatsapp: '573015551234' });
    });
  });

  // ───────────────────────── límite por IP (DEBE IR AL FINAL) ─────────────────────────

  // El contador del limitador es por clase + handler + IP y no se reinicia dentro del minuto: con el límite en 1, la ruta
  // queda bloqueada para el resto del archivo. Por eso esta prueba va al final.
  describe('límite por IP', () => {
    it('superar THROTTLE_SOLICITUDES_LIMIT responde 429 DEMASIADAS_SOLICITUDES', async () => {
      vi.stubEnv('THROTTLE_SOLICITUDES_LIMIT', '1');
      try {
        const url = `${API}/transporte/transportadores/transportes-agudelo/solicitudes`;
        await http.post(url).send(solicitud());
        const r = await http.post(url).send(solicitud()).expect(429);
        expect(r.body.codigo).toBe('DEMASIADAS_SOLICITUDES');
        // El directorio solo tiene el límite general.
        await http.get(`${API}/transporte/transportadores`).expect(200);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});
