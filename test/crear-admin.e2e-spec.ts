/**
 * Pruebas e2e del comando `npm run admin:crear` (src/database/administrador y src/database/cli/crear-admin.ts):
 *
 *   1 · Base nueva SIN demostración (0001–0006, 0009, 0103, 0105 y 0107, lista explícita): crea el primer administrador,
 *       es idempotente, cambia nombre y contraseña, asciende a un comprador, se niega con un vendedor y resuelve el municipio.
 *   2 · El comando de verdad (`tsx src/database/cli/crear-admin.ts`) en modo no interactivo: termina bien, no imprime la
 *       contraseña y falla con código 1 cuando falta algo.
 *   3 · La API completa (base desechable con el juego pequeño): el administrador creado inicia sesión y entra al panel.
 *
 *   docker compose up -d && npm run test:e2e
 */
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { Pool } from 'pg';
import request from 'supertest';
import { vi } from 'vitest';
import {
  crearAdministrador,
  ErrorAdministrador,
  type DatosAdministrador,
} from '../src/database/administrador/administrador-inicial.js';
import { ejecutarMigraciones, esMigracionDeDatosDemo } from '../src/database/migrador.js';
import { API, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';
import { crearBaseVacia } from './helpers/bases-migraciones.js';
import { consultar } from './helpers/profesionales.js';

const ejecutar = promisify(execFile);
const RAIZ = join(import.meta.dirname, '..');
const RONDAS = 4;
/** Valores de prueba evidentes. Ninguna salida del comando debe contener la contraseña. */
const CLAVE = 'clave-de-prueba-admin-1';
const OTRA_CLAVE = 'otra-clave-de-prueba-2';
const DATOS: DatosAdministrador = { nombre: 'Equipo Zu Agro', email: 'admin@prueba-lanzamiento.test', clave: CLAVE };

/** Una base nueva sin demostración, con las migraciones de hoy y las del lanzamiento (no las de otros equipos). */
const PERMITIDAS = new Set(['0001', '0002', '0003', '0004', '0005', '0006', '0009', '0103', '0105', '0107']);
const SIN_DEMO = (a: string): boolean => !PERMITIDAS.has(a.slice(0, 4)) || esMigracionDeDatosDemo(a);

const nueva = await crearBaseVacia('admincrear');
const sinMigrar = await crearBaseVacia('adminsinmigrar');
const conApi = await crearBaseDesechable('adminapi');
if (!nueva || !sinMigrar || !conApi) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e de admin:crear.\n');
  await Promise.all([nueva?.destruir(), sinMigrar?.destruir(), conApi?.destruir()]);
}

interface FilaUsuario {
  id: string;
  nombre: string;
  email: string;
  telefono: string;
  finca: string | null;
  activo: boolean;
  password_hash: string;
  codigo_dane: string;
  municipio: string;
  roles: string[];
  updated_at: string;
}

async function usuario(pool: Pool, email: string): Promise<FilaUsuario | undefined> {
  return (
    await consultar<FilaUsuario>(
      pool,
      `SELECT u.id, u.nombre, u.email, u.telefono, u.finca, u.activo, u.password_hash, m.codigo_dane, m.nombre AS municipio,
              u.updated_at::text,
              ARRAY(SELECT r.codigo FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = u.id ORDER BY r.codigo) AS roles
         FROM usuarios u JOIN municipios m ON m.id = u.municipio_id WHERE lower(u.email) = lower($1)`,
      [email],
    )
  )[0];
}

/** Inserta una cuenta con un rol (como lo haría el registro público), con un hash cualquiera. */
async function cuentaCon(pool: Pool, email: string, rol: string): Promise<void> {
  await pool.query(
    `INSERT INTO usuarios (nombre, email, telefono, password_hash, municipio_id)
     SELECT 'Cuenta de prueba', $1, '+57 300 555 0100', $2, id FROM municipios WHERE codigo_dane = '05001'`,
    [email, await bcrypt.hash('clave-vieja-de-prueba', RONDAS)],
  );
  await pool.query(
    `INSERT INTO usuarios_roles (usuario_id, rol_id)
     SELECT u.id, r.id FROM usuarios u, roles r WHERE u.email = $1 AND r.codigo = $2`,
    [email, rol],
  );
}

async function errorDe(promesa: Promise<unknown>): Promise<ErrorAdministrador> {
  try {
    await promesa;
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorAdministrador);
    return e as ErrorAdministrador;
  }
  throw new Error('Se esperaba un ErrorAdministrador');
}

/** Corre el comando real con estas variables (stdin no es una terminal: nunca puede quedarse esperando). */
async function comando(
  base: string,
  variables: Record<string, string>,
): Promise<{ codigo: number; salida: string; errores: string }> {
  const env: NodeJS.ProcessEnv = { ...process.env, DB_NAME: base, BCRYPT_ROUNDS: String(RONDAS), ...variables };
  for (const v of ['ADMIN_NOMBRE', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'ADMIN_MUNICIPIO'])
    if (!(v in variables)) delete env[v];
  try {
    const { stdout, stderr } = await ejecutar(
      join(RAIZ, 'node_modules', '.bin', 'tsx'),
      [join(RAIZ, 'src', 'database', 'cli', 'crear-admin.ts')],
      { cwd: RAIZ, env, timeout: 60_000 },
    );
    return { codigo: 0, salida: stdout, errores: stderr };
  } catch (e) {
    const fallo = e as { code?: number; stdout?: string; stderr?: string };
    return {
      codigo: typeof fallo.code === 'number' ? fallo.code : -1,
      salida: fallo.stdout ?? '',
      errores: fallo.stderr ?? '',
    };
  }
}

describe.skipIf(!nueva || !sinMigrar || !conApi)('npm run admin:crear (e2e)', () => {
  let app: INestApplication | undefined;

  afterAll(async () => {
    await app?.close();
    await Promise.all([nueva?.destruir(), sinMigrar?.destruir(), conApi?.destruir()]);
  });

  describe('1 · base nueva sin demostración', () => {
    beforeAll(async () => {
      const silencio = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      try {
        await ejecutarMigraciones(nueva!.pool, 'up', { excluir: SIN_DEMO });
      } finally {
        silencio.mockRestore();
      }
    }, 120_000);

    it('arranca sin usuarios: el registro público no puede crear un admin y hasta ahora no había otra vía', async () => {
      expect(Number((await consultar<{ n: string }>(nueva!.pool, 'SELECT count(*) AS n FROM usuarios'))[0].n)).toBe(0);
    });

    it('crea el primer administrador con lo que el resto del sistema espera (rol, municipio, activo, hash bcrypt)', async () => {
      // los datos se limpian aunque quien llame no lo haya hecho (correo en minúsculas y sin espacios)
      const r = await crearAdministrador(
        nueva!.pool,
        { ...DATOS, nombre: ' Equipo Zu Agro ', email: '  Admin@Prueba-Lanzamiento.test ' },
        RONDAS,
      );
      expect(r).toMatchObject({
        accion: 'creado',
        email: 'admin@prueba-lanzamiento.test',
        municipio: 'Bogotá D.C. (Bogotá D.C.)',
        cambios: [],
      });
      const u = await usuario(nueva!.pool, DATOS.email);
      expect(u).toMatchObject({
        id: r.usuarioId,
        nombre: 'Equipo Zu Agro',
        telefono: '',
        finca: null,
        activo: true,
        codigo_dane: '11001',
        roles: ['admin'],
      });
      expect(u!.password_hash).toMatch(/^\$2[aby]\$04\$/);
      expect(u!.password_hash).not.toContain(CLAVE);
      expect(await bcrypt.compare(CLAVE, u!.password_hash)).toBe(true);
    });

    it('es idempotente: con los mismos datos no cambia nada (ni la contraseña ni updated_at)', async () => {
      const antes = await usuario(nueva!.pool, DATOS.email);
      const r = await crearAdministrador(nueva!.pool, DATOS, RONDAS);
      expect(r).toMatchObject({ accion: 'sin_cambios', usuarioId: antes!.id, cambios: [] });
      expect(await usuario(nueva!.pool, DATOS.email)).toEqual(antes);
      expect(Number((await consultar<{ n: string }>(nueva!.pool, 'SELECT count(*) AS n FROM usuarios'))[0].n)).toBe(1);
    });

    it('con otro nombre y otra contraseña la actualiza y reactiva la cuenta (sirve para recuperar el acceso)', async () => {
      await nueva!.pool.query('UPDATE usuarios SET activo = false WHERE email = $1', [DATOS.email]);
      const r = await crearAdministrador(
        nueva!.pool,
        { ...DATOS, nombre: 'Marcela Quintero', clave: OTRA_CLAVE },
        RONDAS,
      );
      expect(r).toMatchObject({ accion: 'actualizado', cambios: ['activo', 'nombre', 'clave'] });
      const u = await usuario(nueva!.pool, DATOS.email);
      expect(u).toMatchObject({ nombre: 'Marcela Quintero', activo: true, roles: ['admin'], codigo_dane: '11001' });
      expect(await bcrypt.compare(OTRA_CLAVE, u!.password_hash)).toBe(true);
      expect(await bcrypt.compare(CLAVE, u!.password_hash)).toBe(false);
    });

    it('ADMIN_MUNICIPIO acepta el código DANE o el nombre sin tildes; uno que no existe no crea nada', async () => {
      const porCodigo = await crearAdministrador(
        nueva!.pool,
        { ...DATOS, email: 'admin.medellin@prueba-lanzamiento.test', municipio: '05001' },
        RONDAS,
      );
      expect(porCodigo.municipio).toBe('Medellín (Antioquia)');
      const porNombre = await crearAdministrador(
        nueva!.pool,
        { ...DATOS, email: 'admin.bucaramanga@prueba-lanzamiento.test', municipio: 'BUCARAMANGA' },
        RONDAS,
      );
      expect(porNombre.municipio).toBe('Bucaramanga (Santander)');
      const sinTilde = await crearAdministrador(
        nueva!.pool,
        { ...DATOS, email: 'admin.bucaramanga@prueba-lanzamiento.test', municipio: 'facatativa' },
        RONDAS,
      );
      expect(sinTilde).toMatchObject({
        accion: 'actualizado',
        cambios: ['municipio'],
        municipio: 'Facatativá (Cundinamarca)',
      });
      const e = await errorDe(
        crearAdministrador(
          nueva!.pool,
          { ...DATOS, email: 'nadie@prueba-lanzamiento.test', municipio: 'Atlántida' },
          RONDAS,
        ),
      );
      expect(e.codigo).toBe('MUNICIPIO_INVALIDO');
      expect(await usuario(nueva!.pool, 'nadie@prueba-lanzamiento.test')).toBeUndefined();
    });

    it('asciende a un comprador existente (queda con un solo rol, admin)', async () => {
      await cuentaCon(nueva!.pool, 'compradora@prueba-lanzamiento.test', 'comprador');
      const r = await crearAdministrador(
        nueva!.pool,
        { ...DATOS, nombre: 'Compradora Ascendida', email: 'compradora@prueba-lanzamiento.test' },
        RONDAS,
      );
      expect(r).toMatchObject({ accion: 'actualizado', rolesAnteriores: ['comprador'] });
      expect(r.cambios).toEqual(['rol', 'nombre', 'clave']);
      expect(await usuario(nueva!.pool, 'compradora@prueba-lanzamiento.test')).toMatchObject({
        roles: ['admin'],
        codigo_dane: '05001',
        telefono: '+57 300 555 0100',
      });
    });

    it('no convierte a un vendedor, anfitrión o profesional (perdería su tienda o ficha) y no cambia nada', async () => {
      for (const rol of ['vendedor', 'anfitrion', 'profesional', 'transportador']) {
        const email = `${rol}@prueba-lanzamiento.test`;
        await cuentaCon(nueva!.pool, email, rol);
        const antes = await usuario(nueva!.pool, email);
        const e = await errorDe(crearAdministrador(nueva!.pool, { ...DATOS, email }, RONDAS));
        expect(e.codigo, rol).toBe('ROL_INCOMPATIBLE');
        expect(e.message).toContain(rol);
        expect(e.message).not.toContain(CLAVE);
        expect(await usuario(nueva!.pool, email)).toEqual(antes);
      }
    });

    it('en una base sin migrar avisa que faltan las migraciones', async () => {
      expect((await errorDe(crearAdministrador(sinMigrar!.pool, DATOS, RONDAS))).codigo).toBe('BASE_SIN_MIGRAR');
    });
  });

  describe('2 · el comando real, sin preguntas (variables ADMIN_*)', () => {
    it('crea la cuenta, termina con código 0 y nunca imprime la contraseña', async () => {
      const r = await comando(nueva!.nombre, {
        ADMIN_NOMBRE: 'Soporte Zu Agro',
        ADMIN_EMAIL: 'soporte@prueba-lanzamiento.test',
        ADMIN_PASSWORD: CLAVE,
        ADMIN_MUNICIPIO: '05001',
      });
      expect(r.errores).toBe('');
      expect(r.codigo).toBe(0);
      expect(r.salida).toMatch(/Administrador creado: Soporte Zu Agro <soporte@prueba-lanzamiento\.test>\./);
      expect(r.salida).toMatch(/Medellín \(Antioquia\)/);
      expect(r.salida + r.errores).not.toContain(CLAVE);
      expect(await usuario(nueva!.pool, 'soporte@prueba-lanzamiento.test')).toMatchObject({ roles: ['admin'] });

      const otraVez = await comando(nueva!.nombre, {
        ADMIN_NOMBRE: 'Soporte Zu Agro',
        ADMIN_EMAIL: 'soporte@prueba-lanzamiento.test',
        ADMIN_PASSWORD: CLAVE,
      });
      expect(otraVez.codigo).toBe(0);
      expect(otraVez.salida).toMatch(/no hubo cambios/);
    }, 60_000);

    it('con datos inválidos, incompletos o sin terminal termina con código 1, explica qué falta y no crea nada', async () => {
      const corta = await comando(nueva!.nombre, {
        ADMIN_NOMBRE: 'Soporte',
        ADMIN_EMAIL: 'corta@prueba-lanzamiento.test',
        ADMIN_PASSWORD: 'corta12',
      });
      expect(corta.codigo).toBe(1);
      expect(corta.errores).toMatch(/al menos 8 caracteres/);
      expect(corta.salida + corta.errores).not.toContain('corta12');

      const incompleto = await comando(nueva!.nombre, {
        ADMIN_EMAIL: 'x@prueba-lanzamiento.test',
        ADMIN_PASSWORD: CLAVE,
      });
      expect(incompleto.codigo).toBe(1);
      expect(incompleto.errores).toMatch(/Faltan ADMIN_NOMBRE/);
      expect(incompleto.salida + incompleto.errores).not.toContain(CLAVE);

      const sinTerminal = await comando(nueva!.nombre, {});
      expect(sinTerminal.codigo).toBe(1);
      expect(sinTerminal.errores).toMatch(/No hay una terminal.*ADMIN_NOMBRE, ADMIN_EMAIL, ADMIN_PASSWORD/s);

      for (const email of ['corta@prueba-lanzamiento.test', 'x@prueba-lanzamiento.test']) {
        expect(await usuario(nueva!.pool, email)).toBeUndefined();
      }
    }, 60_000);
  });

  describe('3 · la API reconoce al administrador creado', () => {
    beforeAll(async () => {
      app = await levantarApp(conApi!.nombre);
    }, 60_000);

    it('inicia sesión con su contraseña, su sesión es de admin y entra al panel', async () => {
      await crearAdministrador(conApi!.pool, { ...DATOS, email: 'primer.admin@prueba-lanzamiento.test' }, RONDAS);
      const http = request(app!.getHttpServer());
      const sesion = await http
        .post(`${API}/auth/login`)
        .send({ email: 'Primer.Admin@prueba-lanzamiento.test', password: CLAVE })
        .expect(200);
      expect(sesion.body.usuario).toMatchObject({
        email: 'primer.admin@prueba-lanzamiento.test',
        roles: ['admin'],
        activo: true,
      });
      expect(sesion.body.usuario).not.toHaveProperty('aliadoId');
      const auth = { Authorization: `Bearer ${sesion.body.accessToken as string}` };
      await http.get(`${API}/auth/me`).set(auth).expect(200);
      await http.get(`${API}/admin/resumen`).set(auth).expect(200);
      await http.get(`${API}/admin/usuarios`).set(auth).expect(200);
      // con otra contraseña, no
      await http
        .post(`${API}/auth/login`)
        .send({ email: 'primer.admin@prueba-lanzamiento.test', password: OTRA_CLAVE })
        .expect(401);
    });
  });
});
