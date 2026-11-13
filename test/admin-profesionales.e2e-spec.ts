/**
 * Pruebas e2e de la moderación de profesionales (Entrega 2A): `GET`/`PATCH /admin/profesionales`, el contador «por
 * verificar» del resumen y los efectos de `PATCH /admin/usuarios/:id` sobre la ficha. Corren en una BASE DESECHABLE propia
 * (ver `helpers/base-desechable.ts`), por eso pueden agregar usuarios sin afectar los conteos fijos de `admin.e2e-spec.ts`.
 *
 *   docker compose up -d && npm run test:e2e
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';
import { consultar, crearFicha, crearUsuario, idDeUsuario } from './helpers/profesionales.js';

const base = await crearBaseDesechable('adminprof');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn(
    '\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de moderación de profesionales.\n',
  );
}

interface FichaAdmin {
  id: string;
  usuarioId: string;
  nombre: string;
  foto: string | null;
  titulo: string;
  especialidad: string | null;
  servicios: unknown[];
  telefono: string;
  email: string;
  estadoFicha: string;
  fichaCompleta: boolean;
  activo: boolean;
  usuarioActivo: boolean;
  visibleEnDirectorio: boolean;
  verificado: boolean;
  verificadoEn: string | null;
  contactosMes: number;
  creadoEn: string;
  actualizadoEn: string;
}

const CLAVES_ADMIN = [
  'id',
  'usuarioId',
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
  'servicios',
  'disponibilidad',
  'estadoFicha',
  'fichaCompleta',
  'activo',
  'usuarioActivo',
  'visibleEnDirectorio',
  'verificadoEn',
  'contactosMes',
  'creadoEn',
  'actualizadoEn',
].sort();

describe.skipIf(!base)('Moderación de profesionales (e2e, base desechable)', () => {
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

  const lista = async (query = '') =>
    (await http.get(`${API}/admin/profesionales${query}`).set(conToken('admin')).expect(200)).body as {
      data: FichaAdmin[];
      meta: Record<string, number>;
    };
  const moderar = (id: string, cuerpo: object, quien = 'admin') =>
    http.patch(`${API}/admin/profesionales/${id}`).set(conToken(quien)).send(cuerpo);
  const publicas = async () =>
    ((await http.get(`${API}/profesionales`).expect(200)).body as { id: string }[]).map((f) => f.id);
  const resumen = async () => (await http.get(`${API}/admin/resumen`).set(conToken('admin')).expect(200)).body;
  const cambiarUsuario = (id: string, cuerpo: object) =>
    http.patch(`${API}/admin/usuarios/${id}`).set(conToken('admin')).send(cuerpo);

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    const pool = base!.pool;
    const nueva = async (
      clave: string,
      nombre: string,
      datos: Parameters<typeof crearFicha>[2],
      usuario: { rol?: string; activo?: boolean } = {},
    ) => {
      ids[clave] = await crearUsuario(pool, {
        nombre,
        email: `${clave}@demo.zuagroo.test`,
        rol: usuario.rol ?? 'profesional',
        activo: usuario.activo,
      });
      fichas[clave] = await crearFicha(pool, ids[clave], datos);
    };
    // dos en revisión (la más reciente primero), una incompleta, una publicada, una desactivada
    await nueva('revisionUno', 'Revisión Uno', {
      verificado: false,
      titulo: 'Médica veterinaria',
      especialidadCodigo: 'veterinaria',
      servicios: [{ nombre: 'Visita al hato', unidad: 'visita' }],
    });
    await sql(`UPDATE profesionales SET updated_at = now() - interval '2 days' WHERE id = $1`, [fichas.revisionUno]);
    await nueva('revisionDos', 'Revisión Dos', { verificado: false });
    await nueva('incompleta', 'Ficha Incompleta', {
      fichaCompleta: false,
      verificado: false,
      titulo: '',
      especialidadCodigo: null,
      telefono: '',
      dias: [],
      descripcion: '',
    });
    await nueva('publicada', 'Ficha Publicada', {});
    await nueva('desactivada', 'Ficha Desactivada', { activo: false });
    // casos que cuentan distinto: en revisión pero con el usuario desactivado; y una ficha huérfana (el usuario ya no es profesional)
    await nueva('revisionInactivo', 'Revisión Inactivo', { verificado: false }, { activo: false });
    await sql(`UPDATE profesionales SET updated_at = now() - interval '1 day' WHERE id = $1`, [
      fichas.revisionInactivo,
    ]);
    await nueva('huerfana', 'Ficha Huérfana', { verificado: false }, { rol: 'comprador' });
    ids.camila = await idDeUsuario(pool, 'camila@demo.zuagroo.test'); // tiene el rol y NO tiene ficha

    for (const [quien, email] of Object.entries({
      admin: 'admin@demo.zuagroo.test',
      comprador: 'carlos@demo.zuagroo.test',
      vendedor: 'ricardo@san-isidro.demo.zuagroo.test',
      transportador: 'wilmer@demo.zuagroo.test',
      camila: 'camila@demo.zuagroo.test',
      publicada: 'publicada@demo.zuagroo.test',
    })) {
      tokens[quien] = await iniciarSesion(app, email);
    }
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  describe('permisos', () => {
    it('sin token 401 y cualquier rol distinto de admin 403 SIN_PERMISO', async () => {
      await http.get(`${API}/admin/profesionales`).expect(401);
      await http.patch(`${API}/admin/profesionales/${fichas.revisionUno}`).send({ verificado: true }).expect(401);
      for (const quien of ['comprador', 'vendedor', 'transportador', 'publicada']) {
        expect((await http.get(`${API}/admin/profesionales`).set(conToken(quien)).expect(403)).body.codigo).toBe(
          'SIN_PERMISO',
        );
        expect((await moderar(fichas.revisionUno, { verificado: true }, quien).expect(403)).body.codigo).toBe(
          'SIN_PERMISO',
        );
      }
      expect(await cuenta('SELECT count(*) AS n FROM profesionales WHERE verificado')).toBe(2); // publicada y desactivada, sin cambios
    });

    it('el administrador no pasa a la ficha propia (mi-perfil es solo para profesionales)', async () => {
      await http.get(`${API}/profesionales/mi-perfil`).set(conToken('admin')).expect(403);
    });
  });

  describe('GET /admin/profesionales', () => {
    it('lista las fichas con rol vigente (no las huérfanas), con en_revision primero y la más reciente antes', async () => {
      const { data, meta } = await lista('?perPage=500');
      expect(data.map((f) => f.nombre)).toEqual([
        'Revisión Dos', // en revisión, la más reciente
        'Revisión Inactivo', // en revisión
        'Revisión Uno', // en revisión, hace 2 días
        'Ficha Incompleta',
        'Ficha Publicada',
        'Ficha Desactivada',
      ]);
      expect(meta).toEqual({ page: 1, perPage: 500, total: 6, totalPages: 1 });
      expect(data.map((f) => f.estadoFicha)).toEqual([
        'en_revision',
        'en_revision',
        'en_revision',
        'incompleta',
        'publicada',
        'desactivada',
      ]);
    });

    it('la forma de ProfesionalAdmin tiene las claves exactas', async () => {
      const [primera] = (await lista()).data;
      expect(Object.keys(primera).sort()).toEqual(CLAVES_ADMIN);
      const uno = (await lista('?q=Revisión Uno')).data[0];
      expect(uno).toMatchObject({
        titulo: 'Médica veterinaria',
        especialidad: 'veterinaria',
        telefono: '+57 315 555 0401',
        email: 'revisionUno@demo.zuagroo.test',
        fichaCompleta: true,
        activo: true,
        usuarioActivo: true,
        visibleEnDirectorio: false,
        verificado: false,
        verificadoEn: null,
        contactosMes: 0,
      });
      expect(uno.servicios).toHaveLength(1);
      expect(uno.creadoEn).toMatch(/-05:00$/);
    });

    it('foto: la clave viaja siempre (null sin foto) y la lista muestra el enlace guardado por el profesional', async () => {
      const antes = (await lista()).data;
      expect(antes.every((f) => 'foto' in f && f.foto === null)).toBe(true);
      const url = 'https://fotos.ejemplo.co/revision-uno.jpg';
      await consultar(base!.pool, 'UPDATE profesionales SET foto = $2 WHERE id = $1', [fichas.revisionUno, url]);
      try {
        const lleno = (await lista('?q=Revisión Uno')).data[0];
        expect(lleno.foto).toBe(url);
        expect((await lista()).data.filter((f) => f.foto !== null)).toHaveLength(1);
      } finally {
        await consultar(base!.pool, 'UPDATE profesionales SET foto = NULL WHERE id = $1', [fichas.revisionUno]);
      }
    });

    it('filtra por estado, verificado, activo y q (sin tildes); combina filtros', async () => {
      const nombres = async (query: string) => (await lista(`?${query}`)).data.map((f) => f.nombre).sort();
      expect(await nombres('estado=en_revision')).toEqual(['Revisión Dos', 'Revisión Inactivo', 'Revisión Uno']);
      expect(await nombres('estado=incompleta')).toEqual(['Ficha Incompleta']);
      expect(await nombres('estado=publicada')).toEqual(['Ficha Publicada']);
      expect(await nombres('estado=desactivada')).toEqual(['Ficha Desactivada']);
      expect(await nombres('verificado=true')).toEqual(['Ficha Desactivada', 'Ficha Publicada']);
      expect(await nombres('verificado=false&activo=true')).toHaveLength(4);
      expect(await nombres('activo=false')).toEqual(['Ficha Desactivada']);
      expect(await nombres('q=revision')).toEqual(['Revisión Dos', 'Revisión Inactivo', 'Revisión Uno']);
      expect(await nombres('q=revisionuno@')).toEqual(['Revisión Uno']); // por correo
      expect(await nombres('q=veterinaria')).toEqual(['Revisión Uno']); // por especialidad
      expect(await nombres('q=rionegro&estado=publicada')).toEqual(['Ficha Publicada']);
      expect(await nombres('q=%25')).toEqual([]);
    });

    it('valida los filtros y pagina', async () => {
      await http.get(`${API}/admin/profesionales?estado=inventado`).set(conToken('admin')).expect(400);
      await http.get(`${API}/admin/profesionales?verificado=quizas`).set(conToken('admin')).expect(400);
      await http.get(`${API}/admin/profesionales?perPage=501`).set(conToken('admin')).expect(400);
      const p1 = await lista('?perPage=4&page=1');
      const p2 = await lista('?perPage=4&page=2');
      expect(p1.meta).toEqual({ page: 1, perPage: 4, total: 6, totalPages: 2 });
      expect(p1.data).toHaveLength(4);
      expect(p2.data).toHaveLength(2);
      expect([...p1.data, ...p2.data].map((f) => f.nombre)).toEqual((await lista()).data.map((f) => f.nombre));
      expect((await lista('?page=9')).data).toEqual([]);
    });
  });

  describe('PATCH /admin/profesionales/:id', () => {
    it('verificado:true publica la ficha, fija verificadoEn y aparece en GET /profesionales', async () => {
      expect(await publicas()).not.toContain(fichas.revisionUno);
      const res = await moderar(fichas.revisionUno, { verificado: true }).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(CLAVES_ADMIN);
      expect(res.body).toMatchObject({
        verificado: true,
        estadoFicha: 'publicada',
        visibleEnDirectorio: true,
        activo: true,
      });
      expect(res.body.verificadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}-05:00$/);
      expect(await publicas()).toContain(fichas.revisionUno);
      expect((await lista('?q=Revisión Uno')).data[0].estadoFicha).toBe('publicada');
    });

    it('verificado:true sobre ficha incompleta: 409 FICHA_INCOMPLETA con detalles', async () => {
      const res = await moderar(fichas.incompleta, { verificado: true }).expect(409);
      expect(res.body.codigo).toBe('FICHA_INCOMPLETA');
      expect(res.body.mensaje).toBe(
        'La ficha todavía no está completa. Pídele al profesional que termine de llenarla.',
      );
      expect(Object.keys(res.body.detalles).sort()).toEqual([
        'descripcion',
        'disponibilidad.dias',
        'especialidad',
        'telefono',
        'titulo',
      ]);
      expect(
        (
          await sql<{ verificado: boolean }>('SELECT verificado FROM profesionales WHERE id = $1', [fichas.incompleta])
        )[0].verificado,
      ).toBe(false);
      // activar o desactivar una incompleta sí se puede
      await moderar(fichas.incompleta, { activo: false }).expect(200);
      await moderar(fichas.incompleta, { activo: true }).expect(200);
    });

    it('verificado:false la saca del directorio y borra verificadoEn', async () => {
      const res = await moderar(fichas.publicada, { verificado: false }).expect(200);
      expect(res.body).toMatchObject({
        verificado: false,
        estadoFicha: 'en_revision',
        verificadoEn: null,
        visibleEnDirectorio: false,
      });
      expect(await publicas()).not.toContain(fichas.publicada);
      await moderar(fichas.publicada, { verificado: true }).expect(200); // vuelve a publicarla
    });

    it('activo:false la deja desactivada y fuera del directorio; activo:true la reactiva', async () => {
      const off = await moderar(fichas.publicada, { activo: false }).expect(200);
      expect(off.body).toMatchObject({
        activo: false,
        verificado: true,
        estadoFicha: 'desactivada',
        visibleEnDirectorio: false,
      });
      expect(await publicas()).not.toContain(fichas.publicada);
      const on = await moderar(fichas.publicada, { activo: true }).expect(200);
      expect(on.body).toMatchObject({ activo: true, estadoFicha: 'publicada', visibleEnDirectorio: true });
      expect(await publicas()).toContain(fichas.publicada);
    });

    it('verificado y activo son independientes y se aplican juntos', async () => {
      // verificar una ficha desactivada la deja desactivada hasta reactivarla
      const a = await moderar(fichas.desactivada, { verificado: true }).expect(200);
      expect(a.body).toMatchObject({ verificado: true, activo: false, estadoFicha: 'desactivada' });
      const b = await moderar(fichas.revisionDos, { verificado: true, activo: false }).expect(200);
      expect(b.body).toMatchObject({ verificado: true, activo: false, estadoFicha: 'desactivada' });
      const c = await moderar(fichas.revisionDos, { verificado: false, activo: true }).expect(200);
      expect(c.body).toMatchObject({ verificado: false, activo: true, estadoFicha: 'en_revision' });
      // si falla una parte (incompleta + verificar) no se aplica la otra
      await moderar(fichas.incompleta, { verificado: true, activo: false }).expect(409);
      expect(
        (await sql<{ activo: boolean }>('SELECT activo FROM profesionales WHERE id = $1', [fichas.incompleta]))[0]
          .activo,
      ).toBe(true);
      await moderar(fichas.desactivada, { activo: true }).expect(200);
    });

    it('PATCH repetido con el mismo valor es idempotente y no mueve verificadoEn', async () => {
      const primera = await moderar(fichas.publicada, { verificado: true }).expect(200);
      const segunda = await moderar(fichas.publicada, { verificado: true, activo: true }).expect(200);
      expect(segunda.body.verificadoEn).toBe(primera.body.verificadoEn);
      expect(segunda.body).toMatchObject({ verificado: true, activo: true, estadoFicha: 'publicada' });
    });

    it('PATCH sin campos: 400 SIN_CAMBIOS; tipos incorrectos: 400; id inexistente, no UUID o sin rol vigente: 404', async () => {
      expect((await moderar(fichas.publicada, {}).expect(400)).body).toEqual({
        codigo: 'SIN_CAMBIOS',
        mensaje: 'No hay cambios para guardar.',
      });
      expect((await moderar(fichas.publicada, { verificado: null }).expect(400)).body.codigo).toBe('SIN_CAMBIOS');
      expect((await moderar(fichas.publicada, { verificado: 'si' }).expect(400)).body).toMatchObject({
        codigo: 'VALIDACION_FALLIDA',
        detalles: { verificado: 'Debe ser verdadero o falso' },
      });
      for (const id of ['00000000-0000-4000-8000-000000000000', 'no-es-uuid', fichas.huerfana]) {
        expect((await moderar(id, { verificado: true }).expect(404)).body).toEqual({
          codigo: 'PROFESIONAL_NO_ENCONTRADO',
          mensaje: 'No encontramos a ese profesional.',
        });
      }
    });

    it('dos verificaciones simultáneas de la misma ficha terminan en un estado coherente', async () => {
      const estados = await Promise.all(
        [1, 2, 3].map(async () => (await moderar(fichas.revisionDos, { verificado: true })).status),
      );
      expect(estados).toEqual([200, 200, 200]);
      expect(
        await cuenta(
          'SELECT count(*) AS n FROM profesionales WHERE id = $1 AND verificado AND verificado_en IS NOT NULL',
          [fichas.revisionDos],
        ),
      ).toBe(1);
      await moderar(fichas.revisionDos, { verificado: false }).expect(200);
    });
  });

  describe('resumen: profesionalesPorVerificar', () => {
    it('cuenta solo las fichas en_revision de usuarios activos con el rol vigente', async () => {
      // en revisión ahora: revisionDos (revisionUno ya se verificó; revisionInactivo no cuenta por su usuario desactivado)
      expect((await resumen()).atencion.profesionalesPorVerificar).toBe(1);
      await moderar(fichas.revisionDos, { verificado: true }).expect(200);
      expect((await resumen()).atencion.profesionalesPorVerificar).toBe(0);
      await moderar(fichas.publicada, { verificado: false }).expect(200);
      expect((await resumen()).atencion.profesionalesPorVerificar).toBe(1);
      await moderar(fichas.publicada, { activo: false }).expect(200); // desactivada ya no cuenta
      expect((await resumen()).atencion.profesionalesPorVerificar).toBe(0);
      await moderar(fichas.publicada, { activo: true, verificado: true }).expect(200);
      await moderar(fichas.revisionDos, { verificado: false }).expect(200);
      expect((await resumen()).atencion).toMatchObject({ profesionalesPorVerificar: 1 });
    });
  });

  describe('PATCH /admin/usuarios/:id y la ficha', () => {
    it('a profesional crea la ficha vacía y es idempotente; el usuario queda con exactamente un rol', async () => {
      const jhon = await idDeUsuario(base!.pool, 'jhon@demo.zuagroo.test');
      expect(await cuenta('SELECT count(*) AS n FROM profesionales WHERE usuario_id = $1', [jhon])).toBe(0);
      const antes = await resumen();
      const res = await cambiarUsuario(jhon, { rol: 'profesional' }).expect(200);
      expect(res.body.roles).toEqual(['profesional']);
      expect(await cuenta('SELECT count(*) AS n FROM usuarios_roles WHERE usuario_id = $1', [jhon])).toBe(1);
      const [ficha] = await sql<Record<string, unknown>>('SELECT * FROM profesionales WHERE usuario_id = $1', [jhon]);
      expect(ficha).toMatchObject({
        activo: true,
        verificado: false,
        ficha_completa: false,
        titulo: '',
        especialidad_codigo: null,
        descripcion: '',
        telefono: '+57 313 555 0203',
        verificado_en: null,
      });
      expect((await lista('?q=jhon')).data[0]).toMatchObject({ estadoFicha: 'incompleta', fichaCompleta: false });
      expect((await resumen()).atencion.profesionalesPorVerificar).toBe(antes.atencion.profesionalesPorVerificar); // incompleta no cuenta
      // idempotente: repetir el cambio no duplica ni pisa la ficha
      await sql(`UPDATE profesionales SET titulo = 'Editada por el dueño' WHERE usuario_id = $1`, [jhon]);
      await cambiarUsuario(jhon, { rol: 'profesional' }).expect(200);
      await cambiarUsuario(jhon, { rol: 'profesional', activo: true }).expect(200);
      expect(await cuenta('SELECT count(*) AS n FROM profesionales WHERE usuario_id = $1', [jhon])).toBe(1);
      expect(
        (await sql<{ titulo: string }>('SELECT titulo FROM profesionales WHERE usuario_id = $1', [jhon]))[0].titulo,
      ).toBe('Editada por el dueño');
    });

    it('con rol ya profesional y ficha ausente la repara (camila no tenía ficha)', async () => {
      expect(await cuenta('SELECT count(*) AS n FROM profesionales WHERE usuario_id = $1', [ids.camila])).toBe(0);
      await cambiarUsuario(ids.camila, { activo: true }).expect(200);
      expect(await cuenta('SELECT count(*) AS n FROM profesionales WHERE usuario_id = $1', [ids.camila])).toBe(1);
      // y el GET de mi-perfil la encuentra (misma ficha)
      const perfil = await http.get(`${API}/profesionales/mi-perfil`).set(conToken('camila')).expect(200);
      expect(perfil.body.estadoFicha).toBe('incompleta');
    });

    it('quitar el rol conserva la ficha, borra la verificación y la saca del directorio; devolver el rol exige verificar de nuevo', async () => {
      expect(await publicas()).toContain(fichas.publicada);
      const res = await cambiarUsuario(ids.publicada, { rol: 'comprador' }).expect(200);
      expect(res.body.roles).toEqual(['comprador']);
      const [ficha] = await sql<Record<string, unknown>>('SELECT * FROM profesionales WHERE id = $1', [
        fichas.publicada,
      ]);
      expect(ficha).toMatchObject({
        verificado: false,
        verificado_en: null,
        ficha_completa: true,
        titulo: 'Zootecnista',
      });
      expect(await cuenta('SELECT count(*) AS n FROM servicios WHERE profesional_id = $1', [fichas.publicada])).toBe(0);
      expect(await publicas()).not.toContain(fichas.publicada);
      expect((await lista()).data.map((f) => f.id)).not.toContain(fichas.publicada); // huérfana: no se lista
      await moderar(fichas.publicada, { verificado: true }).expect(404);
      // vuelve el rol: recupera sus datos, pero sigue sin verificar
      await cambiarUsuario(ids.publicada, { rol: 'profesional' }).expect(200);
      expect(await publicas()).not.toContain(fichas.publicada);
      expect((await lista('?q=Ficha Publicada')).data[0]).toMatchObject({
        estadoFicha: 'en_revision',
        titulo: 'Zootecnista',
        verificado: false,
      });
      await moderar(fichas.publicada, { verificado: true }).expect(200);
      expect(await publicas()).toContain(fichas.publicada);
    });

    it('desactivar al usuario saca la ficha del directorio sin tocar la ficha', async () => {
      const antes = await sql('SELECT verificado, activo, ficha_completa, titulo FROM profesionales WHERE id = $1', [
        fichas.publicada,
      ]);
      await cambiarUsuario(ids.publicada, { activo: false }).expect(200);
      expect(await publicas()).not.toContain(fichas.publicada);
      expect(
        await sql('SELECT verificado, activo, ficha_completa, titulo FROM profesionales WHERE id = $1', [
          fichas.publicada,
        ]),
      ).toEqual(antes);
      expect((await lista('?q=Ficha Publicada')).data[0]).toMatchObject({
        usuarioActivo: false,
        visibleEnDirectorio: false,
        estadoFicha: 'publicada',
      });
      await cambiarUsuario(ids.publicada, { activo: true }).expect(200);
      expect(await publicas()).toContain(fichas.publicada);
    });

    it('cambiar de un rol que no es profesional a otro que tampoco lo es no toca ninguna ficha', async () => {
      const antes = await cuenta('SELECT count(*) AS n FROM profesionales');
      const carlos = await idDeUsuario(base!.pool, 'carlos@demo.zuagroo.test');
      await cambiarUsuario(carlos, { rol: 'transportador' }).expect(200);
      await cambiarUsuario(carlos, { rol: 'comprador' }).expect(200);
      expect(await cuenta('SELECT count(*) AS n FROM profesionales')).toBe(antes);
    });
  });
});
