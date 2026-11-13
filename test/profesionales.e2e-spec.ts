/**
 * Pruebas e2e de profesionales (Entrega 2A): directorio público, ficha propia y registro de contactos. Escriben datos, así
 * que corren contra una BASE DESECHABLE (ver `helpers/base-desechable.ts`). El juego sembrado trae a camila@ con el rol
 * `profesional` pero sin ficha: las fichas se insertan con `base.pool` (ver `helpers/profesionales.ts`).
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';
import {
  cambiarRol,
  consultar,
  crearContacto,
  crearFicha,
  crearUsuario,
  idDeMunicipio,
  idDeUsuario,
} from './helpers/profesionales.js';

const base = await crearBaseDesechable('profesionales');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de profesionales.\n');
}

interface ServicioApi {
  id: string;
  nombre: string;
  descripcion: string;
  precio: number;
  unidad: string;
}
interface FichaApi {
  id: string;
  usuarioId?: string;
  nombre: string;
  foto?: string | null;
  titulo: string;
  especialidad: string | null;
  enfoques: string[];
  descripcion: string;
  experienciaAnios: number;
  municipioId: string;
  municipioNombre: string;
  departamentoNombre: string;
  municipiosAtencion: string[];
  municipiosAtencionIds: string[];
  calificacion: number;
  numCalificaciones: number;
  tarifaConsulta: number;
  telefono: string | null;
  email: string | null;
  verificado: boolean;
  servicios: ServicioApi[];
  disponibilidad: {
    dias: string[];
    horaInicio: string;
    horaFin: string;
    recibeConsultas: boolean;
    modalidades: string[];
  };
  estadoFicha?: string;
  contactosMes?: number;
  contactosPorCanal?: { telefono: number; correo: number; whatsapp: number };
  actualizadoEn?: string;
}

const CLAVES_DIRECTORIO = [
  'id',
  'nombre',
  'foto',
  'titulo',
  'especialidad',
  'enfoques',
  'descripcion',
  'experienciaAnios',
  'municipioId',
  'municipioNombre',
  'departamentoNombre',
  'municipiosAtencion',
  'municipiosAtencionIds',
  'calificacion',
  'numCalificaciones',
  'tarifaConsulta',
  'telefono',
  'email',
  'verificado',
  'destacado', // derivado de la membresía; solo lo trae el directorio público
  'servicios',
  'disponibilidad',
].sort();
const CLAVES_PERFIL = [
  ...CLAVES_DIRECTORIO.filter((c) => c !== 'destacado'),
  'usuarioId',
  'estadoFicha',
  'contactosMes',
  'contactosPorCanal',
  'actualizadoEn',
].sort();

describe.skipIf(!base)('Profesionales (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const fichas: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const sql = <T = Record<string, unknown>>(texto: string, parametros: unknown[] = []) =>
    consultar<T>(base!.pool, texto, parametros);
  const cuenta = async (texto: string, parametros: unknown[] = []): Promise<number> =>
    Number((await sql<{ n: string }>(texto, parametros))[0].n);

  const directorio = (query = '', quien?: string) => {
    const peticion = http.get(`${API}/profesionales${query}`);
    return quien ? peticion.set(conToken(quien)) : peticion;
  };
  const nombres = (cuerpo: FichaApi[]) => cuerpo.map((f) => f.nombre);

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    const pool = base!.pool;

    // ── directorio: 5 publicadas ──
    ids.camila = await idDeUsuario(pool, 'camila@demo.zuagroo.test');
    fichas.camila = await crearFicha(pool, ids.camila, {
      titulo: 'Zootecnista',
      especialidadCodigo: 'zootecnia',
      enfoques: ['Nutrición animal'],
      municipio: 'Rionegro',
      atencion: ['Rionegro', 'Medellín'],
      servicios: [
        { nombre: 'Formulación de raciones', unidad: 'proyecto' },
        { nombre: 'Visita de nutrición', unidad: 'visita' },
      ],
    });
    ids.natalia = await crearUsuario(pool, {
      nombre: 'Natalia Ospina',
      email: 'natalia@demo.zuagroo.test',
      rol: 'profesional',
      municipio: 'Medellín',
    });
    fichas.natalia = await crearFicha(pool, ids.natalia, {
      titulo: 'Médica veterinaria',
      especialidadCodigo: 'veterinaria',
      enfoques: ['Bovinos de leche', 'Sanidad del hato'],
      municipio: 'Medellín',
      atencion: ['Santa Rosa de Osos'],
      calificacion: 4.6,
      numCalificaciones: 35,
      tarifaConsulta: 130_000,
      servicios: [
        { nombre: 'Visita técnica al hato', unidad: 'visita' },
        { nombre: 'Servicio retirado', activo: false },
      ],
    });
    ids.julio = await crearUsuario(pool, {
      nombre: 'Julio César Mendoza',
      email: 'julio@demo.zuagroo.test',
      rol: 'profesional',
      municipio: 'Fusagasugá',
    });
    fichas.julio = await crearFicha(pool, ids.julio, {
      titulo: 'Ingeniero agrónomo',
      especialidadCodigo: 'agronomia',
      enfoques: ['Café'],
      municipio: 'Fusagasugá',
      atencion: ['Zipaquirá', 'Facatativá'],
      calificacion: 4.6,
      numCalificaciones: 12,
    });
    ids.diana = await crearUsuario(pool, {
      nombre: 'Diana Torres',
      email: 'diana@demo.zuagroo.test',
      rol: 'profesional',
      municipio: 'Bucaramanga',
    });
    fichas.diana = await crearFicha(pool, ids.diana, {
      titulo: 'Bióloga acuicultora',
      especialidadCodigo: 'piscicultura',
      enfoques: ['Tilapia'],
      municipio: 'Bucaramanga',
      atencion: ['San Gil'],
      calificacion: 4,
      numCalificaciones: 3,
    });
    ids.zoila = await crearUsuario(pool, {
      nombre: 'Zoila Agrícola',
      email: 'zoila@demo.zuagroo.test',
      rol: 'profesional',
      municipio: 'Facatativá',
    });
    fichas.zoila = await crearFicha(pool, ids.zoila, {
      titulo: 'Ingeniera agrícola',
      especialidadCodigo: 'ingenieria_agricola',
      enfoques: ['Riego'],
      municipio: 'Facatativá',
      modalidades: ['virtual'],
    });

    // ── fuera del directorio ──
    ids.sinVerificar = await crearUsuario(pool, {
      nombre: 'Sin Verificar',
      email: 'sinverificar@demo.zuagroo.test',
      rol: 'profesional',
    });
    fichas.sinVerificar = await crearFicha(pool, ids.sinVerificar, { verificado: false });
    ids.desactivada = await crearUsuario(pool, {
      nombre: 'Ficha Desactivada',
      email: 'desactivada@demo.zuagroo.test',
      rol: 'profesional',
    });
    fichas.desactivada = await crearFicha(pool, ids.desactivada, { activo: false });
    ids.inactivo = await crearUsuario(pool, {
      nombre: 'Usuario Inactivo',
      email: 'inactivo@demo.zuagroo.test',
      rol: 'profesional',
      activo: false,
    });
    fichas.inactivo = await crearFicha(pool, ids.inactivo);
    ids.sinRol = await crearUsuario(pool, {
      nombre: 'Sin Rol Vigente',
      email: 'sinrol@demo.zuagroo.test',
      rol: 'comprador',
    });
    fichas.sinRol = await crearFicha(pool, ids.sinRol);
    ids.incompleta = await crearUsuario(pool, {
      nombre: 'Ficha Incompleta',
      email: 'incompleta@demo.zuagroo.test',
      rol: 'profesional',
    });
    fichas.incompleta = await crearFicha(pool, ids.incompleta, {
      fichaCompleta: false,
      verificado: false,
      titulo: '',
      especialidadCodigo: null,
      telefono: '',
      dias: [],
    });
    ids.noConsulta = await crearUsuario(pool, {
      nombre: 'Pausa Total',
      email: 'pausa@demo.zuagroo.test',
      rol: 'profesional',
    });
    fichas.noConsulta = await crearFicha(pool, ids.noConsulta, {
      recibeConsultas: false,
      titulo: 'Zootecnista en pausa',
      enfoques: ['Pausa'],
    });

    for (const [quien, email] of Object.entries({
      admin: 'admin@demo.zuagroo.test',
      comprador: 'carlos@demo.zuagroo.test',
      vendedor: 'ricardo@san-isidro.demo.zuagroo.test',
      transportador: 'wilmer@demo.zuagroo.test',
      camila: 'camila@demo.zuagroo.test',
      natalia: 'natalia@demo.zuagroo.test',
    })) {
      tokens[quien] = await iniciarSesion(app, email);
    }
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  // ───────────────────────── directorio público ─────────────────────────

  describe('GET /profesionales (directorio)', () => {
    it('anónimo: solo fichas activas y verificadas, con telefono y email en null', async () => {
      const res = await directorio().expect(200);
      const cuerpo = res.body as FichaApi[];
      expect(nombres(cuerpo).sort()).toEqual(
        [
          'Camila Arboleda',
          'Diana Torres',
          'Julio César Mendoza',
          'Natalia Ospina',
          'Zoila Agrícola',
          'Pausa Total',
        ].sort(),
      );
      for (const f of cuerpo) {
        expect(f.telefono).toBeNull();
        expect(f.email).toBeNull();
        expect(f.verificado).toBe(true);
      }
    });

    it('con sesión de cualquier rol: telefono y email llenos', async () => {
      for (const quien of ['admin', 'comprador', 'vendedor', 'transportador', 'camila']) {
        const cuerpo = (await directorio('', quien).expect(200)).body as FichaApi[];
        expect(cuerpo.length).toBe(6);
        for (const f of cuerpo) {
          expect(f.telefono, quien).toMatch(/^\+57/);
          expect(f.email, quien).toMatch(/@demo\.zuagroo\.test$/);
        }
      }
      const natalia = ((await directorio('', 'comprador')).body as FichaApi[]).find(
        (f) => f.nombre === 'Natalia Ospina',
      );
      expect(natalia?.email).toBe('natalia@demo.zuagroo.test');
    });

    it('token vencido, inválido o de refresco en ruta pública: responde 200 como anónimo', async () => {
      const jwt = new JwtService({});
      const secreto = process.env.JWT_ACCESS_SECRET;
      const vencido = await jwt.signAsync(
        {
          sub: ids.camila,
          typ: 'access',
          nombre: 'Camila',
          roles: ['profesional'],
          exp: Math.floor(Date.now() / 1000) - 60,
        },
        { secret: secreto },
      );
      const refresco = await jwt.signAsync(
        { sub: ids.camila, typ: 'refresh' },
        { secret: process.env.JWT_REFRESH_SECRET, expiresIn: 60 },
      );
      for (const token of [vencido, 'no.es.un.jwt', refresco]) {
        const res = await http
          .get(`${API}/profesionales`)
          .set({ Authorization: `Bearer ${token}` })
          .expect(200);
        expect(res.body.length).toBe(6);
        for (const f of res.body as FichaApi[]) expect(f.telefono).toBeNull();
      }
    });

    it('un usuario desactivado con token todavía vigente se trata como visitante (no ve teléfonos)', async () => {
      const id = await crearUsuario(base!.pool, {
        nombre: 'Luz Desactivada',
        email: 'luzdes@demo.zuagroo.test',
        rol: 'comprador',
      });
      tokens.luzdes = await iniciarSesion(app, 'luzdes@demo.zuagroo.test');
      expect(((await directorio('', 'luzdes').expect(200)).body as FichaApi[])[0].telefono).not.toBeNull();
      await sql('UPDATE usuarios SET activo = false WHERE id = $1', [id]);
      expect(((await directorio('', 'luzdes').expect(200)).body as FichaApi[])[0].telefono).toBeNull();
    });

    it('excluye: no verificada, desactivada, usuario inactivo, sin rol profesional, incompleta', async () => {
      const cuerpo = (await directorio().expect(200)).body as FichaApi[];
      const ides = cuerpo.map((f) => f.id);
      for (const excluida of ['sinVerificar', 'desactivada', 'inactivo', 'sinRol', 'incompleta'])
        expect(ides, excluida).not.toContain(fichas[excluida]);
      // y un cambio en la base se refleja de inmediato
      await sql('UPDATE profesionales SET activo = false WHERE id = $1', [fichas.zoila]);
      expect(((await directorio().expect(200)).body as FichaApi[]).map((f) => f.id)).not.toContain(fichas.zoila);
      await sql('UPDATE profesionales SET activo = true WHERE id = $1', [fichas.zoila]);
    });

    it('filtra por especialidad, por municipio base y de atención, y por q sin tildes; combina filtros', async () => {
      const por = async (query: string) => nombres((await directorio(query).expect(200)).body).sort();
      expect(await por('?especialidad=veterinaria')).toEqual(['Natalia Ospina']);
      expect(await por('?especialidad=ingenieria_agricola')).toEqual(['Zoila Agrícola']);
      const fusa = await idDeMunicipio(base!.pool, 'Fusagasugá');
      const sro = await idDeMunicipio(base!.pool, 'Santa Rosa de Osos');
      const medellin = await idDeMunicipio(base!.pool, 'Medellín');
      expect(await por(`?municipio=${fusa}`)).toEqual(['Julio César Mendoza']); // base
      expect(await por(`?municipio=${sro}`)).toEqual(['Natalia Ospina']); // solo de atención
      expect(await por(`?municipio=${medellin}`)).toEqual(['Camila Arboleda', 'Natalia Ospina']); // base de una, atención de la otra
      expect(await por('?municipio=00000000-0000-4000-8000-000000000000')).toEqual([]); // UUID válido que no existe
      expect(await por('?q=ingenieria agricola')).toEqual(['Zoila Agrícola']); // por nombre de la especialidad, sin tildes
      expect(await por('?q=NUTRICION')).toEqual(['Camila Arboleda']); // enfoque, sin tildes ni mayúsculas
      expect(await por('?q=bucaramanga')).toEqual(['Diana Torres']); // municipio base
      expect(await por('?q=cesar')).toEqual(['Julio César Mendoza']); // nombre
      expect(await por('?q=tilapia')).toEqual(['Diana Torres']);
      expect(await por('?q=%25')).toEqual([]); // el % literal no es comodín
      expect(await por(`?especialidad=veterinaria&municipio=${medellin}&q=bovinos`)).toEqual(['Natalia Ospina']);
      expect(await por(`?especialidad=zootecnia&municipio=${fusa}`)).toEqual([]);
      expect(await por('?q=')).toHaveLength(6); // vacío = sin filtro
      expect(await por('?q=%00')).toHaveLength(6); // un byte NUL se descarta: no es un 500 de la base
    });

    it("valida parámetros: especialidad desconocida o 'todas' y municipio no UUID dan 400 VALIDACION_FALLIDA", async () => {
      for (const [query, detalles] of [
        ['?especialidad=todas', { especialidad: 'Valor no permitido' }],
        ['?especialidad=brujeria', { especialidad: 'Valor no permitido' }],
        ['?municipio=Rionegro', { municipio: 'Identificador no válido' }],
        [`?q=${'a'.repeat(81)}`, { q: 'Máximo 80 caracteres' }],
      ] as const) {
        const res = await directorio(query).expect(400);
        expect(res.body).toMatchObject({ codigo: 'VALIDACION_FALLIDA', detalles });
      }
    });

    it('ordena por calificación, opiniones y nombre', async () => {
      const cuerpo = (await directorio().expect(200)).body as FichaApi[];
      expect(nombres(cuerpo)).toEqual([
        'Natalia Ospina', // 4,6 con 35
        'Julio César Mendoza', // 4,6 con 12
        'Diana Torres', // 4,0
        'Camila Arboleda', // sin calificar, por nombre
        'Pausa Total',
        'Zoila Agrícola',
      ]);
    });

    it('la forma de la respuesta tiene exactamente las claves del contrato y no incluye usuarioId', async () => {
      const [natalia] = (await directorio().expect(200)).body as FichaApi[];
      expect(Object.keys(natalia).sort()).toEqual(CLAVES_DIRECTORIO);
      expect(natalia).not.toHaveProperty('usuarioId');
      expect(natalia).toMatchObject({ destacado: false }); // sin membresía no hay insignia
      expect(Object.keys(natalia.disponibilidad).sort()).toEqual([
        'dias',
        'horaFin',
        'horaInicio',
        'modalidades',
        'recibeConsultas',
      ]);
      expect(Object.keys(natalia.servicios[0]).sort()).toEqual(['descripcion', 'id', 'nombre', 'precio', 'unidad']);
      expect(natalia).toMatchObject({
        especialidad: 'veterinaria',
        verificado: true,
        calificacion: 4.6,
        numCalificaciones: 35,
        tarifaConsulta: 130000,
        municipioNombre: 'Medellín',
        departamentoNombre: 'Antioquia',
        experienciaAnios: 5,
        disponibilidad: {
          dias: ['lun', 'mar', 'mie', 'jue', 'vie'],
          horaInicio: '08:00',
          horaFin: '17:00',
          recibeConsultas: true,
          modalidades: ['visita', 'virtual'],
        },
      });
    });

    it('foto viaja siempre: null si la ficha no tiene y el enlace cuando lo tiene (anónimo y con sesión)', async () => {
      const lista = (await directorio().expect(200)).body as FichaApi[];
      expect(lista.every((f) => 'foto' in f)).toBe(true);
      expect(lista.every((f) => f.foto === null)).toBe(true);
      const { id } = lista[0];
      await sql('UPDATE profesionales SET foto = $2 WHERE id = $1', [id, 'https://fotos.ejemplo.co/natalia.jpg']);
      try {
        const conFoto = (await directorio().expect(200)).body as FichaApi[];
        expect(conFoto.find((f) => f.id === id)?.foto).toBe('https://fotos.ejemplo.co/natalia.jpg');
        expect(conFoto.filter((f) => f.id !== id).every((f) => f.foto === null)).toBe(true);
        const conSesion = (await directorio('', 'comprador').expect(200)).body as FichaApi[];
        expect(conSesion.find((f) => f.id === id)?.foto).toBe('https://fotos.ejemplo.co/natalia.jpg');
      } finally {
        await sql('UPDATE profesionales SET foto = NULL WHERE id = $1', [id]);
      }
    });

    it('incluye Cache-Control no-store y Vary Authorization', async () => {
      for (const quien of [undefined, 'comprador']) {
        const res = await directorio('', quien).expect(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.headers['vary']).toMatch(/Authorization/i);
      }
    });

    it('municipiosAtencion y municipiosAtencionIds tienen el mismo largo y orden (alfabético sin tildes)', async () => {
      const cuerpo = (await directorio().expect(200)).body as FichaApi[];
      const julio = cuerpo.find((f) => f.nombre === 'Julio César Mendoza')!;
      expect(julio.municipiosAtencion).toEqual(['Facatativá', 'Zipaquirá']);
      for (const f of cuerpo) {
        expect(f.municipiosAtencion).toHaveLength(f.municipiosAtencionIds.length);
        for (const [i, id] of f.municipiosAtencionIds.entries()) {
          expect((await sql<{ nombre: string }>('SELECT nombre FROM municipios WHERE id = $1', [id]))[0].nombre).toBe(
            f.municipiosAtencion[i],
          );
        }
      }
    });

    it('servicios dados de baja no aparecen y el resto sale en el orden guardado', async () => {
      const natalia = ((await directorio().expect(200)).body as FichaApi[]).find((f) => f.nombre === 'Natalia Ospina')!;
      expect(natalia.servicios.map((s) => s.nombre)).toEqual(['Visita técnica al hato']);
      const camila = ((await directorio().expect(200)).body as FichaApi[]).find((f) => f.nombre === 'Camila Arboleda')!;
      expect(camila.servicios.map((s) => [s.nombre, s.unidad])).toEqual([
        ['Formulación de raciones', 'proyecto'],
        ['Visita de nutrición', 'visita'],
      ]);
    });

    it('respeta el tope de 300 fichas', async () => {
      await sql(`
        INSERT INTO usuarios (nombre, email, telefono, password_hash, municipio_id)
        SELECT 'Masivo ' || n, 'masivo' || n || '@demo.zuagroo.test', '+57 300 555 0100', a.password_hash, m.id
          FROM generate_series(1, 305) n, usuarios a, municipios m
         WHERE a.email = 'admin@demo.zuagroo.test' AND m.nombre = 'Rionegro'`);
      await sql(
        `INSERT INTO usuarios_roles (usuario_id, rol_id) SELECT u.id, r.id FROM usuarios u, roles r WHERE u.email LIKE 'masivo%' AND r.codigo = 'profesional'`,
      );
      await sql(`
        INSERT INTO profesionales (usuario_id, municipio_id, titulo, especialidad_codigo, descripcion, telefono, dias_atencion, verificado, ficha_completa)
        SELECT u.id, u.municipio_id, 'Zootecnista', 'zootecnia', 'Descripción suficiente para la ficha.', '+57 300 555 0100', ARRAY['lun'], true, true
          FROM usuarios u WHERE u.email LIKE 'masivo%'`);
      expect(((await directorio().expect(200)).body as FichaApi[]).length).toBe(300);
      await sql(`DELETE FROM profesionales WHERE usuario_id IN (SELECT id FROM usuarios WHERE email LIKE 'masivo%')`);
      await sql(`DELETE FROM usuarios_roles WHERE usuario_id IN (SELECT id FROM usuarios WHERE email LIKE 'masivo%')`);
      await sql(`DELETE FROM usuarios WHERE email LIKE 'masivo%'`);
    });
  });

  // ───────────────────────── ficha propia ─────────────────────────

  describe('/profesionales/mi-perfil (ficha propia)', () => {
    const cuerpoValido = (municipioId: string, otros: Partial<Record<string, unknown>> = {}) => ({
      titulo: 'Zootecnista',
      especialidad: 'zootecnia',
      enfoques: ['Nutrición animal', 'Aves de postura'],
      descripcion: 'Ayudo a granjas avícolas y ganaderas a bajar el costo de alimentación sin perder producción.',
      experienciaAnios: 9,
      municipioId,
      municipiosAtencionIds: [municipioId],
      tarifaConsulta: 90000,
      telefono: '+57 315 555 0401',
      servicios: [
        {
          nombre: 'Formulación de raciones',
          descripcion: 'Dieta por etapa productiva.',
          precio: 110000,
          unidad: 'proyecto',
        },
        { nombre: 'Visita de nutrición a la finca', descripcion: '', precio: 190000, unidad: 'visita' },
      ],
      disponibilidad: {
        dias: ['vie', 'lun', 'mar'],
        horaInicio: '08:00',
        horaFin: '17:00',
        recibeConsultas: true,
        modalidades: ['visita', 'virtual'],
      },
      ...otros,
    });
    const miPerfil = (quien: string) => http.get(`${API}/profesionales/mi-perfil`).set(conToken(quien));
    const guardar = (quien: string, cuerpo: object) =>
      http.put(`${API}/profesionales/mi-perfil`).set(conToken(quien)).send(cuerpo);
    const fichaDe = async (usuarioId: string) =>
      (await sql<Record<string, unknown>>('SELECT * FROM profesionales WHERE usuario_id = $1', [usuarioId]))[0];
    let rionegro: string;
    let medellin: string;

    beforeAll(async () => {
      rionegro = await idDeMunicipio(base!.pool, 'Rionegro');
      medellin = await idDeMunicipio(base!.pool, 'Medellín');
      // jhon@ era comprador: lo promueve el «administrador» (sin ficha) y vuelve a iniciar sesión para que el token traiga el rol
      ids.jhon = await idDeUsuario(base!.pool, 'jhon@demo.zuagroo.test');
      await cambiarRol(base!.pool, ids.jhon, 'profesional');
      tokens.jhon = await iniciarSesion(app, 'jhon@demo.zuagroo.test');
    });

    it('sin token: 401; comprador, vendedor, admin y transportador: 403 SIN_PERMISO (mi-perfil no se toma por :id)', async () => {
      await http.get(`${API}/profesionales/mi-perfil`).expect(401);
      await http.put(`${API}/profesionales/mi-perfil`).send(cuerpoValido(rionegro)).expect(401);
      for (const quien of ['comprador', 'vendedor', 'admin', 'transportador']) {
        for (const res of [
          await miPerfil(quien).expect(403),
          await guardar(quien, cuerpoValido(rionegro)).expect(403),
        ]) {
          expect(res.body).toEqual({ codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' });
        }
      }
    });

    it('profesional sin ficha: GET la crea vacía en estado incompleta, idempotente en llamadas repetidas', async () => {
      expect(await cuenta('SELECT count(*) AS n FROM profesionales WHERE usuario_id = $1', [ids.jhon])).toBe(0);
      const res = await miPerfil('jhon').expect(200);
      expect(res.body).toMatchObject({
        usuarioId: ids.jhon,
        nombre: 'Jhon Fredy Ortiz',
        titulo: '',
        especialidad: null,
        enfoques: [],
        descripcion: '',
        experienciaAnios: 0,
        municipioNombre: 'Bucaramanga',
        departamentoNombre: 'Santander',
        municipiosAtencion: [],
        municipiosAtencionIds: [],
        calificacion: 0,
        numCalificaciones: 0,
        tarifaConsulta: 0,
        telefono: '+57 313 555 0203',
        email: 'jhon@demo.zuagroo.test',
        verificado: false,
        servicios: [],
        disponibilidad: {
          dias: [],
          horaInicio: '08:00',
          horaFin: '17:00',
          recibeConsultas: true,
          modalidades: ['visita', 'virtual'],
        },
        estadoFicha: 'incompleta',
        contactosMes: 0,
        contactosPorCanal: { telefono: 0, correo: 0, whatsapp: 0 },
      });
      expect(res.body.actualizadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}-05:00$/);
      const otra = await miPerfil('jhon').expect(200);
      expect(otra.body.id).toBe(res.body.id);
      expect(await cuenta('SELECT count(*) AS n FROM profesionales WHERE usuario_id = $1', [ids.jhon])).toBe(1);
      // dos GET simultáneos sobre un usuario sin ficha tampoco duplican
      const id2 = await crearUsuario(base!.pool, {
        nombre: 'Carrera Uno',
        email: 'carrera@demo.zuagroo.test',
        rol: 'profesional',
      });
      tokens.carrera = await iniciarSesion(app, 'carrera@demo.zuagroo.test');
      const paralelas = await Promise.all([miPerfil('carrera'), miPerfil('carrera'), miPerfil('carrera')]);
      expect(paralelas.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(await cuenta('SELECT count(*) AS n FROM profesionales WHERE usuario_id = $1', [id2])).toBe(1);
    });

    it('GET devuelve la forma exacta (incluye estadoFicha, contactosMes, contactosPorCanal, actualizadoEn; sin vistasMes)', async () => {
      const res = await miPerfil('jhon').expect(200);
      expect(Object.keys(res.body).sort()).toEqual(CLAVES_PERFIL);
      expect(res.body).not.toHaveProperty('vistasMes');
    });

    it('PUT guarda y devuelve la ficha re-leída; incompleta pasa a en_revision', async () => {
      const antes = await miPerfil('jhon').expect(200);
      const res = await guardar('jhon', cuerpoValido(rionegro)).expect(200);
      expect(res.body).toMatchObject({
        id: antes.body.id,
        titulo: 'Zootecnista',
        especialidad: 'zootecnia',
        enfoques: ['Nutrición animal', 'Aves de postura'],
        experienciaAnios: 9,
        municipioId: rionegro,
        municipioNombre: 'Rionegro',
        departamentoNombre: 'Antioquia',
        municipiosAtencion: ['Rionegro'],
        municipiosAtencionIds: [rionegro],
        tarifaConsulta: 90000,
        verificado: false,
        estadoFicha: 'en_revision',
        disponibilidad: {
          dias: ['lun', 'mar', 'vie'],
          horaInicio: '08:00',
          horaFin: '17:00',
          recibeConsultas: true,
          modalidades: ['visita', 'virtual'],
        },
      });
      expect(res.body.servicios.map((s: ServicioApi) => [s.nombre, s.precio, s.unidad])).toEqual([
        ['Formulación de raciones', 110000, 'proyecto'],
        ['Visita de nutrición a la finca', 190000, 'visita'],
      ]);
      expect(res.body.actualizadoEn > antes.body.actualizadoEn).toBe(true);
      expect(await fichaDe(ids.jhon)).toMatchObject({ ficha_completa: true, verificado: false, activo: true });
      expect((await miPerfil('jhon').expect(200)).body).toEqual(res.body);
    });

    it('PUT conserva los ids de servicios existentes, respeta el id nuevo del cliente y genera uno si falta', async () => {
      const actuales = (await miPerfil('jhon').expect(200)).body.servicios as ServicioApi[];
      const idCliente = '5b2f1d0e-7c43-4a8e-9f10-2d6c8a1b3e57';
      const res = await guardar(
        'jhon',
        cuerpoValido(rionegro, {
          servicios: [
            {
              id: actuales[0].id,
              nombre: 'Formulación de raciones (nueva versión)',
              descripcion: '',
              precio: 120000,
              unidad: 'proyecto',
            },
            {
              id: actuales[1].id.toUpperCase(),
              nombre: actuales[1].nombre,
              descripcion: '',
              precio: 190000,
              unidad: 'visita',
            },
            {
              id: idCliente,
              nombre: 'Acompañamiento mensual',
              descripcion: 'Informe cada mes.',
              precio: 600000,
              unidad: 'mes',
            },
            { nombre: 'Servicio sin id', descripcion: '', precio: 0, unidad: 'hora' },
          ],
        }),
      ).expect(200);
      const servicios = res.body.servicios as ServicioApi[];
      expect(servicios.map((s) => s.id).slice(0, 3)).toEqual([actuales[0].id, actuales[1].id, idCliente]);
      expect(servicios[3].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(new Set(servicios.map((s) => s.id)).size).toBe(4);
      expect(servicios[0]).toMatchObject({ nombre: 'Formulación de raciones (nueva versión)', precio: 120000 });
      // las filas se actualizaron, no se borraron y recrearon
      expect(
        await cuenta(
          'SELECT count(*) AS n FROM servicios s JOIN profesionales p ON p.id = s.profesional_id WHERE p.usuario_id = $1',
          [ids.jhon],
        ),
      ).toBe(4);
    });

    it('PUT respeta el orden de los servicios', async () => {
      const actuales = (await miPerfil('jhon').expect(200)).body.servicios as ServicioApi[];
      const invertidos = [...actuales]
        .reverse()
        .map(({ id, nombre, descripcion, precio, unidad }) => ({ id, nombre, descripcion, precio, unidad }));
      const res = await guardar('jhon', cuerpoValido(rionegro, { servicios: invertidos })).expect(200);
      expect((res.body.servicios as ServicioApi[]).map((s) => s.id)).toEqual(invertidos.map((s) => s.id));
      expect(((await miPerfil('jhon')).body.servicios as ServicioApi[]).map((s) => s.id)).toEqual(
        invertidos.map((s) => s.id),
      );
    });

    it('PUT con un byte NUL o un arreglo dentro de servicios: 400 VALIDACION_FALLIDA, no un 500', async () => {
      const antes = (await miPerfil('jhon').expect(200)).body;
      const nul = await guardar('jhon', cuerpoValido(rionegro, { titulo: 'Zoo\u0000tecnista' })).expect(400);
      expect(nul.body).toMatchObject({
        codigo: 'VALIDACION_FALLIDA',
        detalles: { titulo: 'Contiene caracteres no válidos' },
      });
      const anidado = await guardar('jhon', cuerpoValido(rionegro, { servicios: [[]] })).expect(400);
      expect(anidado.body).toMatchObject({
        codigo: 'VALIDACION_FALLIDA',
        detalles: { servicios: 'Debe ser un objeto' },
      });
      expect((await miPerfil('jhon').expect(200)).body).toEqual(antes);
    });

    it('PUT con id de servicio de otro profesional: 400 en servicios.N.id y no cambia nada', async () => {
      const ajeno = (
        await sql<{ id: string }>('SELECT id FROM servicios WHERE profesional_id = $1 AND activo LIMIT 1', [
          fichas.natalia,
        ])
      )[0].id;
      const antes = (await miPerfil('jhon').expect(200)).body;
      const res = await guardar(
        'jhon',
        cuerpoValido(rionegro, {
          titulo: 'Título que no debe guardarse',
          servicios: [
            { nombre: 'Primero válido', descripcion: '', precio: 1, unidad: 'hora' },
            { id: ajeno, nombre: 'Robado', descripcion: '', precio: 1, unidad: 'hora' },
          ],
        }),
      ).expect(400);
      expect(res.body).toMatchObject({
        codigo: 'VALIDACION_FALLIDA',
        detalles: { 'servicios.1.id': 'Identificador no válido' },
      });
      expect(Object.keys(res.body.detalles)).toEqual(['servicios.1.id']);
      expect((await miPerfil('jhon').expect(200)).body).toEqual(antes);
      expect(
        (await sql<{ profesional_id: string }>('SELECT profesional_id FROM servicios WHERE id = $1', [ajeno]))[0]
          .profesional_id,
      ).toBe(fichas.natalia);
    });

    it('PUT sin un servicio lo da de baja; reenviar su id lo reactiva con el mismo id', async () => {
      const actuales = (await miPerfil('jhon').expect(200)).body.servicios as ServicioApi[];
      const quitado = actuales[0];
      const resto = actuales
        .slice(1)
        .map(({ id, nombre, descripcion, precio, unidad }) => ({ id, nombre, descripcion, precio, unidad }));
      const sin = await guardar('jhon', cuerpoValido(rionegro, { servicios: resto })).expect(200);
      expect((sin.body.servicios as ServicioApi[]).map((s) => s.id)).not.toContain(quitado.id);
      expect(
        (await sql<{ activo: boolean }>('SELECT activo FROM servicios WHERE id = $1', [quitado.id]))[0].activo,
      ).toBe(false);
      const con = await guardar(
        'jhon',
        cuerpoValido(rionegro, {
          servicios: [{ id: quitado.id, nombre: quitado.nombre, descripcion: '', precio: 5, unidad: 'hora' }, ...resto],
        }),
      ).expect(200);
      expect((con.body.servicios as ServicioApi[])[0]).toMatchObject({ id: quitado.id, precio: 5 });
      expect(
        (await sql<{ activo: boolean }>('SELECT activo FROM servicios WHERE id = $1', [quitado.id]))[0].activo,
      ).toBe(true);
      // y sin servicios en absoluto la ficha sigue siendo válida
      expect((await guardar('jhon', cuerpoValido(rionegro, { servicios: [] })).expect(200)).body.servicios).toEqual([]);
    });

    it('PUT devuelve 400 con detalles por campo para cada regla de validación', async () => {
      const res = await guardar('jhon', {
        titulo: '  ',
        especialidad: 'zootecnia',
        enfoques: ['x', 'ok', 'a'.repeat(41)],
        descripcion: 'corta',
        experienciaAnios: 61,
        municipioId: 'no-uuid',
        municipiosAtencionIds: ['tampoco'],
        tarifaConsulta: 5_000_001,
        telefono: 'abc',
        servicios: [
          { nombre: 'Bien', descripcion: '', precio: 10, unidad: 'hora' },
          { nombre: 'a', descripcion: 'x'.repeat(161), precio: -1, unidad: 'hora' },
        ],
        disponibilidad: { dias: [], horaInicio: '9:00', horaFin: '17:00', recibeConsultas: true, modalidades: [] },
      }).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(res.body.detalles).sort()).toEqual(
        [
          'titulo',
          'enfoques.0',
          'enfoques.2',
          'descripcion',
          'experienciaAnios',
          'municipioId',
          'municipiosAtencionIds.0',
          'tarifaConsulta',
          'telefono',
          'servicios.1.nombre',
          'servicios.1.descripcion',
          'servicios.1.precio',
          'disponibilidad.dias',
          'disponibilidad.horaInicio',
          'disponibilidad.modalidades',
        ].sort(),
      );
      // forma incorrecta (la valida el ValidationPipe): sin disponibilidad, precio como texto y unidad desconocida
      const forma = await guardar('jhon', {
        ...cuerpoValido(rionegro),
        disponibilidad: undefined,
        servicios: [{ nombre: 'Bien', descripcion: '', precio: '10', unidad: 'semana' }],
      }).expect(400);
      expect(Object.keys(forma.body.detalles).sort()).toEqual([
        'disponibilidad',
        'servicios.0.precio',
        'servicios.0.unidad',
      ]);
    });

    it('PUT con municipio o municipio de atención inexistente: 400 con clave exacta', async () => {
      const fantasma = '00000000-0000-4000-8000-000000000001';
      const res = await guardar('jhon', cuerpoValido(fantasma, { municipiosAtencionIds: [rionegro, fantasma] })).expect(
        400,
      );
      expect(res.body.detalles).toEqual({
        municipioId: 'Ese municipio no existe',
        'municipiosAtencionIds.1': 'Ese municipio no existe',
      });
    });

    it('PUT con visita y sin municipiosAtencionIds agrega el municipio base; solo virtual no lo agrega', async () => {
      const conVisita = await guardar('jhon', cuerpoValido(medellin, { municipiosAtencionIds: [] })).expect(200);
      expect(conVisita.body).toMatchObject({ municipiosAtencion: ['Medellín'], municipiosAtencionIds: [medellin] });
      const virtual = await guardar(
        'jhon',
        cuerpoValido(medellin, {
          municipiosAtencionIds: [],
          disponibilidad: {
            dias: ['lun'],
            horaInicio: '08:00',
            horaFin: '12:00',
            recibeConsultas: true,
            modalidades: ['virtual'],
          },
        }),
      ).expect(200);
      expect(virtual.body).toMatchObject({ municipiosAtencion: [], municipiosAtencionIds: [] });
      // los servicios nuevos de un perfil solo virtual se guardan como virtuales
      const nuevo = await guardar(
        'jhon',
        cuerpoValido(medellin, {
          municipiosAtencionIds: [],
          servicios: [{ nombre: 'Asesoría por videollamada', descripcion: '', precio: 50000, unidad: 'hora' }],
          disponibilidad: {
            dias: ['lun'],
            horaInicio: '08:00',
            horaFin: '12:00',
            recibeConsultas: true,
            modalidades: ['virtual'],
          },
        }),
      ).expect(200);
      expect(
        (
          await sql<{ modalidad: string }>('SELECT modalidad FROM servicios WHERE id = $1', [
            nuevo.body.servicios[0].id,
          ])
        )[0].modalidad,
      ).toBe('virtual');
    });

    it('PUT ignora verificado, activo, calificacion, estadoFicha, usuarioId y los campos que no son editables', async () => {
      const antes = await fichaDe(ids.jhon);
      const res = await guardar('jhon', {
        ...cuerpoValido(rionegro),
        verificado: true,
        activo: false,
        calificacion: 5,
        numCalificaciones: 99,
        estadoFicha: 'publicada',
        usuarioId: ids.camila,
        nombre: 'Otro Nombre',
        email: 'otro@correo.test',
        vistasMes: 1000,
        contactosMes: 1000,
      }).expect(200);
      expect(res.body).toMatchObject({
        verificado: false,
        calificacion: 0,
        numCalificaciones: 0,
        estadoFicha: 'en_revision',
        usuarioId: ids.jhon,
        nombre: 'Jhon Fredy Ortiz',
        email: 'jhon@demo.zuagroo.test',
      });
      expect(res.body).not.toHaveProperty('vistasMes');
      const despues = await fichaDe(ids.jhon);
      expect(despues).toMatchObject({
        verificado: antes.verificado,
        activo: antes.activo,
        calificacion: antes.calificacion,
        usuario_id: ids.jhon,
      });
      expect(await cuenta('SELECT count(*) AS n FROM usuarios WHERE email = $1', ['otro@correo.test'])).toBe(0);
    });

    it('PUT sobre ficha publicada la mantiene publicada; sobre desactivada la mantiene desactivada', async () => {
      const publicada = await guardar(
        'natalia',
        cuerpoValido(medellin, { titulo: 'Médica veterinaria', especialidad: 'veterinaria' }),
      ).expect(200);
      expect(publicada.body).toMatchObject({ estadoFicha: 'publicada', verificado: true, id: fichas.natalia });
      expect(((await directorio().expect(200)).body as FichaApi[]).map((f) => f.id)).toContain(fichas.natalia);
      await sql('UPDATE profesionales SET activo = false WHERE id = $1', [fichas.natalia]);
      const desactivada = await guardar(
        'natalia',
        cuerpoValido(medellin, { titulo: 'Médica veterinaria', especialidad: 'veterinaria' }),
      ).expect(200);
      expect(desactivada.body).toMatchObject({ estadoFicha: 'desactivada', verificado: true });
      expect((await miPerfil('natalia').expect(200)).body.estadoFicha).toBe('desactivada'); // el dueño siempre ve la propia
      await sql('UPDATE profesionales SET activo = true WHERE id = $1', [fichas.natalia]);
    });

    it('PUT es atómico: un error de validación no cambia ni servicios ni datos', async () => {
      const antes = await sql('SELECT * FROM profesionales WHERE usuario_id = $1', [ids.jhon]);
      const serviciosAntes = await sql(
        'SELECT id, nombre, precio, orden, activo FROM servicios WHERE profesional_id = $1 ORDER BY id',
        [antes[0].id],
      );
      await guardar('jhon', cuerpoValido(rionegro, { titulo: 'Cambio', servicios: [], tarifaConsulta: -5 })).expect(
        400,
      );
      expect(await sql('SELECT * FROM profesionales WHERE usuario_id = $1', [ids.jhon])).toEqual(antes);
      expect(
        await sql('SELECT id, nombre, precio, orden, activo FROM servicios WHERE profesional_id = $1 ORDER BY id', [
          antes[0].id,
        ]),
      ).toEqual(serviciosAntes);
    });

    describe('foto de perfil (enlace opcional)', () => {
      const FOTO = 'https://fotos.ejemplo.co/jhon.jpg';
      const MENSAJE = 'Debe ser un enlace http o https de hasta 500 caracteres';

      it('sin foto: GET devuelve foto null y la ficha completa no la exige', async () => {
        await sql('UPDATE profesionales SET foto = NULL WHERE usuario_id = $1', [ids.jhon]);
        const res = await miPerfil('jhon').expect(200);
        expect(res.body).toHaveProperty('foto', null);
        const guardada = await guardar('jhon', cuerpoValido(rionegro)).expect(200); // sin la clave `foto`
        expect(guardada.body.foto).toBeNull();
        expect(guardada.body.estadoFicha).toBe(res.body.estadoFicha);
      });

      it('PUT con foto la guarda, la devuelve re-leída y la escribe en la base', async () => {
        const res = await guardar('jhon', cuerpoValido(rionegro, { foto: FOTO })).expect(200);
        expect(res.body.foto).toBe(FOTO);
        expect((await fichaDe(ids.jhon)).foto).toBe(FOTO);
        expect((await miPerfil('jhon').expect(200)).body.foto).toBe(FOTO);
      });

      it('PUT sin la clave `foto` NO cambia la que ya tiene (compatibilidad con clientes anteriores)', async () => {
        await guardar('jhon', cuerpoValido(rionegro, { foto: FOTO })).expect(200);
        const res = await guardar('jhon', cuerpoValido(rionegro, { titulo: 'Zootecnista senior' })).expect(200);
        expect(res.body).toMatchObject({ titulo: 'Zootecnista senior', foto: FOTO });
        expect((await fichaDe(ids.jhon)).foto).toBe(FOTO);
      });

      it('PUT con `foto: null` o vacía la quita; se recorta y acepta http y https', async () => {
        await guardar('jhon', cuerpoValido(rionegro, { foto: FOTO })).expect(200);
        expect((await guardar('jhon', cuerpoValido(rionegro, { foto: null })).expect(200)).body.foto).toBeNull();
        expect((await fichaDe(ids.jhon)).foto).toBeNull();

        await guardar('jhon', cuerpoValido(rionegro, { foto: FOTO })).expect(200);
        expect((await guardar('jhon', cuerpoValido(rionegro, { foto: '   ' })).expect(200)).body.foto).toBeNull();

        const recortada = await guardar('jhon', cuerpoValido(rionegro, { foto: `  ${FOTO}  ` })).expect(200);
        expect(recortada.body.foto).toBe(FOTO);
        const http = await guardar('jhon', cuerpoValido(rionegro, { foto: 'http://fotos.ejemplo.co/a.png' })).expect(
          200,
        );
        expect(http.body.foto).toBe('http://fotos.ejemplo.co/a.png');
      });

      it('PUT con foto inválida: 400 VALIDACION_FALLIDA con detalles.foto y no cambia nada', async () => {
        await guardar('jhon', cuerpoValido(rionegro, { foto: FOTO })).expect(200);
        const antes = await fichaDe(ids.jhon);
        const malas: unknown[] = [
          'jhon.jpg',
          'ftp://fotos.ejemplo.co/a.jpg',
          'javascript:alert(1)',
          'https://fotos ejemplo.co/a.jpg',
          `https://fotos.ejemplo.co/${'a'.repeat(500)}`, // 525 caracteres: pasa el tope del DTO y lo rechaza el dominio
          `https://fotos.ejemplo.co/${'a'.repeat(2001)}`, // lo corta el DTO antes de llegar al dominio
          123,
          { url: FOTO },
        ];
        for (const foto of malas) {
          const res = await guardar('jhon', cuerpoValido(rionegro, { titulo: 'No debe guardarse', foto })).expect(400);
          expect(res.body.codigo, JSON.stringify(foto)).toBe('VALIDACION_FALLIDA');
          expect(res.body.detalles, JSON.stringify(foto)).toEqual({ foto: MENSAJE });
        }
        expect(await fichaDe(ids.jhon)).toEqual(antes);
      });

      it('un error de foto se reporta junto a los demás campos inválidos', async () => {
        const res = await guardar('jhon', cuerpoValido(rionegro, { titulo: ' ', foto: 'no-es-url' })).expect(400);
        expect(Object.keys(res.body.detalles).sort()).toEqual(['foto', 'titulo']);
      });
    });

    it('profesional al que le quitan el rol con token vigente recibe 403 en GET y PUT', async () => {
      const id = await crearUsuario(base!.pool, {
        nombre: 'Pierde Rol',
        email: 'pierderol@demo.zuagroo.test',
        rol: 'profesional',
      });
      await crearFicha(base!.pool, id);
      tokens.pierderol = await iniciarSesion(app, 'pierderol@demo.zuagroo.test');
      await miPerfil('pierderol').expect(200);
      await cambiarRol(base!.pool, id, 'comprador'); // el JWT todavía dice «profesional»
      for (const res of [
        await miPerfil('pierderol').expect(403),
        await guardar('pierderol', cuerpoValido(rionegro)).expect(403),
      ]) {
        expect(res.body).toEqual({
          codigo: 'SIN_PERMISO',
          mensaje: 'Esta sección es solo para profesionales del agro.',
        });
      }
    });

    it('usuario desactivado con token vigente recibe 403 USUARIO_INACTIVO', async () => {
      const id = await crearUsuario(base!.pool, {
        nombre: 'Se Desactiva',
        email: 'sedesactiva@demo.zuagroo.test',
        rol: 'profesional',
      });
      tokens.sedesactiva = await iniciarSesion(app, 'sedesactiva@demo.zuagroo.test');
      await sql('UPDATE usuarios SET activo = false WHERE id = $1', [id]);
      for (const res of [
        await miPerfil('sedesactiva').expect(403),
        await guardar('sedesactiva', cuerpoValido(rionegro)).expect(403),
      ]) {
        expect(res.body.codigo).toBe('USUARIO_INACTIVO');
      }
    });

    it('contactosMes cuenta solo los últimos 30 días y contactosPorCanal suma contactosMes', async () => {
      const visitante = ids.sinRol;
      for (const [canal, diasAtras] of [
        ['telefono', 29],
        ['telefono', 1],
        ['telefono', 0],
        ['correo', 31],
        ['whatsapp', 5],
        ['correo', 90],
      ] as const) {
        await crearContacto(base!.pool, { profesionalId: fichas.camila, usuarioId: visitante, canal, diasAtras });
      }
      const res = await miPerfil('camila').expect(200);
      expect(res.body.contactosPorCanal).toEqual({ telefono: 3, correo: 0, whatsapp: 1 });
      expect(res.body.contactosMes).toBe(4);
      expect(res.body.contactosMes).toBe(
        Object.values(res.body.contactosPorCanal as Record<string, number>).reduce((a, b) => a + b, 0),
      );
    });
  });

  // ───────────────────────── contactos ─────────────────────────

  describe('POST /profesionales/:id/contactos', () => {
    const contactar = (id: string, quien: string | undefined, cuerpo: object = { canal: 'whatsapp' }) => {
      const peticion = http.post(`${API}/profesionales/${id}/contactos`);
      return (quien ? peticion.set(conToken(quien)) : peticion).send(cuerpo);
    };
    const eventos = (profesionalId: string, usuarioId?: string) =>
      sql<{ canal: string }>(
        `SELECT canal FROM profesional_contactos WHERE profesional_id = $1 ${usuarioId ? 'AND usuario_id = $2' : ''} ORDER BY canal`,
        usuarioId ? [profesionalId, usuarioId] : [profesionalId],
      );

    it('sin sesión: 401', async () => {
      await contactar(fichas.julio, undefined).expect(401);
    });

    it('404 PROFESIONAL_NO_ENCONTRADO: id inexistente, no UUID y ficha no publicada', async () => {
      for (const id of [
        '00000000-0000-4000-8000-000000000000',
        'no-es-uuid',
        fichas.sinVerificar,
        fichas.desactivada,
        fichas.inactivo,
        fichas.sinRol,
        fichas.incompleta,
      ]) {
        const res = await contactar(id, 'comprador').expect(404);
        expect(res.body).toEqual({ codigo: 'PROFESIONAL_NO_ENCONTRADO', mensaje: 'No encontramos a ese profesional.' });
      }
      expect(
        await cuenta('SELECT count(*) AS n FROM profesional_contactos WHERE profesional_id = ANY($1::uuid[])', [
          [fichas.sinVerificar, fichas.desactivada, fichas.incompleta],
        ]),
      ).toBe(0);
    });

    it('409 CONTACTO_PROPIO y 409 NO_RECIBE_CONSULTAS', async () => {
      expect((await contactar(fichas.natalia, 'natalia').expect(409)).body).toEqual({
        codigo: 'CONTACTO_PROPIO',
        mensaje: 'No puedes registrar un contacto en tu propia ficha.',
      });
      expect((await contactar(fichas.noConsulta, 'comprador').expect(409)).body).toEqual({
        codigo: 'NO_RECIBE_CONSULTAS',
        mensaje: 'Este profesional no está recibiendo consultas por ahora.',
      });
      expect((await eventos(fichas.natalia)).length + (await eventos(fichas.noConsulta)).length).toBe(0);
    });

    it('400 con canal ausente o inválido', async () => {
      for (const cuerpo of [{}, { canal: 'sms' }, { canal: 5 }, { canal: null }]) {
        const res = await contactar(fichas.julio, 'comprador', cuerpo).expect(400);
        expect(res.body).toMatchObject({ codigo: 'VALIDACION_FALLIDA', detalles: { canal: 'Valor no permitido' } });
      }
    });

    it('204 y crea el evento; cualquier rol con sesión puede', async () => {
      for (const [quien, canal] of [
        ['comprador', 'telefono'],
        ['vendedor', 'correo'],
        ['admin', 'whatsapp'],
        ['transportador', 'telefono'],
        ['camila', 'correo'],
      ] as const) {
        const res = await contactar(fichas.julio, quien, { canal }).expect(204);
        expect(res.text).toBe('');
      }
      const filas = await sql<{ canal: string; usuario_id: string }>(
        'SELECT canal, usuario_id FROM profesional_contactos WHERE profesional_id = $1',
        [fichas.julio],
      );
      expect(filas).toHaveLength(5);
      expect(filas.map((f) => f.usuario_id)).toContain(await idDeUsuario(base!.pool, 'carlos@demo.zuagroo.test'));
    });

    it('el mismo canal del mismo usuario en la misma hora no duplica el evento; otro canal sí', async () => {
      const carlos = await idDeUsuario(base!.pool, 'carlos@demo.zuagroo.test');
      await contactar(fichas.diana, 'comprador', { canal: 'whatsapp' }).expect(204);
      await contactar(fichas.diana, 'comprador', { canal: 'whatsapp' }).expect(204); // misma respuesta, sin duplicar
      expect(await eventos(fichas.diana, carlos)).toEqual([{ canal: 'whatsapp' }]);
      await contactar(fichas.diana, 'comprador', { canal: 'telefono' }).expect(204);
      expect(await eventos(fichas.diana, carlos)).toEqual([{ canal: 'telefono' }, { canal: 'whatsapp' }]);
      // otro usuario, mismo canal: sí cuenta
      await contactar(fichas.diana, 'vendedor', { canal: 'whatsapp' }).expect(204);
      expect(await eventos(fichas.diana)).toHaveLength(3);
      // pasada la hora, el mismo canal vuelve a contar
      await sql(
        `UPDATE profesional_contactos SET created_at = now() - interval '2 hours' WHERE profesional_id = $1 AND usuario_id = $2`,
        [fichas.diana, carlos],
      );
      await contactar(fichas.diana, 'comprador', { canal: 'whatsapp' }).expect(204);
      expect(await eventos(fichas.diana, carlos)).toHaveLength(3);
    });

    it('peticiones simultáneas del mismo usuario y canal registran un solo evento', async () => {
      const respuestas = await Promise.all(
        [1, 2, 3, 4, 5].map(() => contactar(fichas.zoila, 'comprador', { canal: 'correo' })),
      );
      expect(respuestas.map((r) => r.status)).toEqual([204, 204, 204, 204, 204]);
      expect(await eventos(fichas.zoila)).toEqual([{ canal: 'correo' }]);
    });

    it('usuario desactivado con token vigente recibe 403 USUARIO_INACTIVO y no registra nada', async () => {
      const id = await crearUsuario(base!.pool, {
        nombre: 'Contacto Inactivo',
        email: 'continactivo@demo.zuagroo.test',
        rol: 'comprador',
      });
      tokens.continactivo = await iniciarSesion(app, 'continactivo@demo.zuagroo.test');
      await sql('UPDATE usuarios SET activo = false WHERE id = $1', [id]);
      expect((await contactar(fichas.julio, 'continactivo').expect(403)).body.codigo).toBe('USUARIO_INACTIVO');
      expect(await cuenta('SELECT count(*) AS n FROM profesional_contactos WHERE usuario_id = $1', [id])).toBe(0);
    });

    it('lo que registra el contacto lo ve el dueño en contactosMes', async () => {
      const antes = (await http.get(`${API}/profesionales/mi-perfil`).set(conToken('natalia')).expect(200)).body
        .contactosMes as number;
      await contactar(fichas.natalia, 'admin', { canal: 'telefono' }).expect(204);
      const despues = (await http.get(`${API}/profesionales/mi-perfil`).set(conToken('natalia')).expect(200)).body;
      expect(despues.contactosMes).toBe(antes + 1);
      expect(despues.contactosPorCanal.telefono).toBeGreaterThan(0);
    });

    // DEBE ser la última prueba del archivo: el contador del limitador es por clase + handler + IP y no se reinicia, así
    // que con el límite en 1 esta ruta queda bloqueada durante el resto del minuto.
    it('superar THROTTLE_CONTACTOS_LIMIT responde 429 DEMASIADAS_SOLICITUDES', async () => {
      // El límite se lee en cada petición; las demás pruebas corren con el valor holgado de vitest.config.e2e.ts.
      vi.stubEnv('THROTTLE_CONTACTOS_LIMIT', '1');
      try {
        await contactar(fichas.julio, 'comprador', { canal: 'telefono' });
        const bloqueada = await contactar(fichas.julio, 'comprador', { canal: 'telefono' }).expect(429);
        expect(bloqueada.body.codigo).toBe('DEMASIADAS_SOLICITUDES');
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});
