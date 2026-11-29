/**
 * Primer administrador de una instalación real (`npm run admin:crear`, ver `src/database/cli/crear-admin.ts`).
 *
 * Con `INCLUIR_DATOS_DEMO=false` la base arranca sin usuarios y el registro público solo crea compradores, vendedores y
 * anfitriones: hace falta una vía, fuera de la API, para tener el primer `admin`. Este módulo valida los datos con las
 * mismas reglas del registro (`modules/usuarios/reglas-cuenta.ts`) y deja la cuenta lista en una sola transacción:
 *
 *   * Correo nuevo: crea el usuario (activo, sin teléfono ni finca, con municipio) con el rol `admin`.
 *   * Correo existente: la cuenta queda como administradora activa con ese nombre y esa contraseña. Un comprador se
 *     asciende (un usuario tiene un solo rol, como en el panel); un vendedor, anfitrión, profesional o transportador NO,
 *     porque perdería su tienda, establecimiento o ficha: para el administrador se usa otro correo.
 *   * Idempotente: repetirlo con los mismos datos no cambia nada (la contraseña se compara con el hash guardado).
 *
 * La contraseña nunca se imprime ni se guarda en claro: solo viaja hasta `bcrypt`.
 */
import bcrypt from 'bcryptjs';
import { isEmail } from 'class-validator';
import type { Pool } from 'pg';
import { Consulta } from '../consulta.js';
import {
  hashClave,
  MAX_CLAVE,
  MAX_EMAIL,
  MAX_NOMBRE,
  MIN_CLAVE,
  normalizarEmail,
} from '../../modules/usuarios/reglas-cuenta.js';

/** Mínimo de letras del nombre (la misma regla de «Mi perfil»: `NOMBRE_INVALIDO`). */
export const MIN_NOMBRE = 3;
/**
 * Municipio que recibe el administrador si no se indica otro (Bogotá D.C.). Para cambiarlo se repite el comando con
 * `ADMIN_MUNICIPIO` (el panel de administración no tiene «Mi perfil»).
 */
export const MUNICIPIO_POR_DEFECTO = '11001';
/** Intentos por pregunta en el modo interactivo antes de rendirse. */
export const INTENTOS = 3;

export type CodigoErrorAdministrador =
  | 'DATOS_INCOMPLETOS'
  | 'DATOS_INVALIDOS'
  | 'DEMASIADOS_INTENTOS'
  | 'SIN_TERMINAL'
  | 'CANCELADO'
  | 'BASE_SIN_MIGRAR'
  | 'MUNICIPIO_INVALIDO'
  | 'ROL_INCOMPATIBLE'
  | 'EMAIL_EN_USO';

/** Error esperado del comando: su mensaje se muestra tal cual (nunca contiene la contraseña). */
export class ErrorAdministrador extends Error {
  constructor(
    readonly codigo: CodigoErrorAdministrador,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorAdministrador';
  }
}

export interface DatosAdministrador {
  nombre: string;
  email: string;
  clave: string;
  /** Código DANE (5 dígitos) o nombre del municipio. Sin él: Bogotá D.C. al crear; al actualizar, no se toca. */
  municipio?: string;
}

// ───────── validación (mismas reglas del registro) ─────────

export function problemaNombre(nombre: string): string | null {
  const limpio = nombre.trim();
  if (limpio.length < MIN_NOMBRE) return `Escribe el nombre completo (mínimo ${MIN_NOMBRE} letras).`;
  if (limpio.length > MAX_NOMBRE) return `El nombre admite máximo ${MAX_NOMBRE} caracteres.`;
  return null;
}

export function problemaEmail(email: string): string | null {
  const limpio = normalizarEmail(email);
  if (limpio.length > MAX_EMAIL) return `El correo admite máximo ${MAX_EMAIL} caracteres.`;
  if (!isEmail(limpio)) return 'El correo no es válido (revisa la @ y el dominio).';
  return null;
}

/** Nunca incluye la contraseña en el mensaje. */
export function problemaClave(clave: string): string | null {
  if (clave.length < MIN_CLAVE) return `La contraseña debe tener al menos ${MIN_CLAVE} caracteres.`;
  if (clave.length > MAX_CLAVE) return `La contraseña admite máximo ${MAX_CLAVE} caracteres.`;
  return null;
}

/** Limpia y valida los datos; si algo falla, un solo error con todos los problemas. */
export function validarDatos(crudos: DatosAdministrador): DatosAdministrador {
  const problemas = [problemaNombre(crudos.nombre), problemaEmail(crudos.email), problemaClave(crudos.clave)].filter(
    (p): p is string => p !== null,
  );
  if (problemas.length) {
    throw new ErrorAdministrador('DATOS_INVALIDOS', `Datos no válidos:\n - ${problemas.join('\n - ')}`);
  }
  const municipio = crudos.municipio?.trim();
  return {
    nombre: crudos.nombre.trim(),
    email: normalizarEmail(crudos.email),
    clave: crudos.clave,
    ...(municipio ? { municipio } : {}),
  };
}

// ───────── origen de los datos: variables de entorno o terminal ─────────

export const VARIABLES = ['ADMIN_NOMBRE', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'] as const;

export type OrigenDatos = { modo: 'entorno'; datos: DatosAdministrador } | { modo: 'interactivo'; municipio?: string };

/**
 * Con alguna de `ADMIN_NOMBRE`, `ADMIN_EMAIL` o `ADMIN_PASSWORD` definida, el modo es no interactivo y deben estar las tres
 * (`ADMIN_MUNICIPIO` es opcional en ambos modos). Sin ninguna, se pregunta en la terminal.
 */
export function origenDeLosDatos(env: Record<string, string | undefined>): OrigenDatos {
  const valor = (clave: string): string => env[clave] ?? '';
  const municipio = valor('ADMIN_MUNICIPIO').trim() || undefined;
  if (VARIABLES.every((v) => valor(v) === '')) return { modo: 'interactivo', ...(municipio ? { municipio } : {}) };
  const faltan = VARIABLES.filter((v) => valor(v) === '');
  if (faltan.length) {
    throw new ErrorAdministrador(
      'DATOS_INCOMPLETOS',
      `Faltan ${faltan.join(', ')}. En modo no interactivo se necesitan ${VARIABLES.join(', ')} (ADMIN_MUNICIPIO es opcional).`,
    );
  }
  return {
    modo: 'entorno',
    datos: validarDatos({
      nombre: valor('ADMIN_NOMBRE'),
      email: valor('ADMIN_EMAIL'),
      clave: valor('ADMIN_PASSWORD'),
      ...(municipio ? { municipio } : {}),
    }),
  };
}

/** Lo que el modo interactivo necesita de la terminal (en las pruebas, un doble). */
export interface Preguntador {
  /** Pregunta y muestra lo que se escribe. */
  preguntar(texto: string): Promise<string>;
  /** Pregunta sin mostrar nada de lo que se escribe (contraseñas). */
  preguntarOculto(texto: string): Promise<string>;
  /** Muestra un aviso (p. ej. por qué se repite una pregunta). */
  avisar(texto: string): void;
}

async function hastaQueSirva(
  p: Preguntador,
  pedir: () => Promise<string>,
  problema: (valor: string) => string | null,
): Promise<string> {
  for (let intento = 1; intento <= INTENTOS; intento++) {
    const valor = await pedir();
    const error = problema(valor);
    if (!error) return valor;
    p.avisar(error);
  }
  throw new ErrorAdministrador(
    'DEMASIADOS_INTENTOS',
    `Demasiados intentos (${INTENTOS}): vuelve a ejecutar el comando.`,
  );
}

/** Pide nombre, correo y contraseña (oculta y con confirmación). Repite cada pregunta hasta `INTENTOS` veces. */
export async function pedirDatos(p: Preguntador, municipio?: string): Promise<DatosAdministrador> {
  const nombre = await hastaQueSirva(p, () => p.preguntar('Nombre completo: '), problemaNombre);
  const email = await hastaQueSirva(p, () => p.preguntar('Correo electrónico: '), problemaEmail);
  let clave: string | undefined;
  for (let intento = 1; intento <= INTENTOS && clave === undefined; intento++) {
    const primera = await p.preguntarOculto(`Contraseña (mínimo ${MIN_CLAVE} caracteres; no se ve al escribirla): `);
    const error = problemaClave(primera);
    if (error) {
      p.avisar(error);
      continue;
    }
    const segunda = await p.preguntarOculto('Repite la contraseña: ');
    if (segunda !== primera) {
      p.avisar('Las contraseñas no coinciden.');
      continue;
    }
    clave = primera;
  }
  if (clave === undefined) {
    throw new ErrorAdministrador(
      'DEMASIADOS_INTENTOS',
      `Demasiados intentos (${INTENTOS}): vuelve a ejecutar el comando.`,
    );
  }
  return validarDatos({ nombre, email, clave, ...(municipio ? { municipio } : {}) });
}

// ───────── base de datos ─────────

export type CambioAdministrador = 'rol' | 'activo' | 'nombre' | 'clave' | 'municipio';

export interface ResultadoAdministrador {
  accion: 'creado' | 'actualizado' | 'sin_cambios';
  usuarioId: string;
  nombre: string;
  email: string;
  /** «Bogotá D.C. (Bogotá D.C.)»: municipio y departamento de la cuenta. */
  municipio: string;
  cambios: CambioAdministrador[];
  /** Roles que tenía la cuenta antes (vacío si se creó). */
  rolesAnteriores: string[];
}

interface Municipio {
  id: string;
  etiqueta: string;
}

const SELECT_MUNICIPIO = `SELECT m.id, m.nombre || ' (' || d.nombre || ')' AS etiqueta
                            FROM municipios m JOIN departamentos d ON d.id = m.departamento_id`;

/** Código DANE (5 dígitos) o nombre sin distinguir mayúsculas ni tildes; sin texto, Bogotá D.C. (o el primero por código). */
async function resolverMunicipio(tx: Consulta, texto: string | undefined): Promise<Municipio> {
  if (!texto) {
    const porDefecto = await tx.fila<Municipio>(
      `${SELECT_MUNICIPIO} ORDER BY (m.codigo_dane = $1) DESC, m.codigo_dane LIMIT 1`,
      [MUNICIPIO_POR_DEFECTO],
    );
    if (!porDefecto) {
      throw new ErrorAdministrador(
        'BASE_SIN_MIGRAR',
        'La base no tiene municipios: aplica primero las migraciones (incluye la 0009_datos_referencia).',
      );
    }
    return porDefecto;
  }
  const encontrados = /^\d{5}$/.test(texto)
    ? await tx.filas<Municipio>(`${SELECT_MUNICIPIO} WHERE m.codigo_dane = $1`, [texto])
    : await tx.filas<Municipio>(
        `${SELECT_MUNICIPIO} WHERE lower(unaccent(m.nombre)) = lower(unaccent($1)) ORDER BY m.codigo_dane`,
        [texto],
      );
  if (encontrados.length === 1) return encontrados[0];
  throw new ErrorAdministrador(
    'MUNICIPIO_INVALIDO',
    encontrados.length
      ? `Hay ${encontrados.length} municipios llamados «${texto}»: usa su código DANE de 5 dígitos en ADMIN_MUNICIPIO.`
      : `No encontramos el municipio «${texto}». Usa su código DANE de 5 dígitos (p. ej. 11001 para Bogotá D.C.) o su nombre exacto.`,
  );
}

interface CuentaExistente {
  id: string;
  nombre: string;
  activo: boolean;
  passwordHash: string;
  municipioId: string;
  municipio: string;
  roles: string[];
}

/** Roles que se pueden convertir en administrador sin perder nada (tienda, establecimiento, ficha…). */
const ROLES_ASCENDIBLES: ReadonlySet<string> = new Set(['admin', 'comprador']);

async function aplicar(tx: Consulta, datos: DatosAdministrador, rondas: number): Promise<ResultadoAdministrador> {
  const rol = await tx.fila<{ id: string }>(`SELECT id FROM roles WHERE codigo = 'admin'`);
  if (!rol) {
    throw new ErrorAdministrador('BASE_SIN_MIGRAR', 'La base no tiene el rol «admin»: aplica primero las migraciones.');
  }

  const existente = await tx.fila<CuentaExistente>(
    `SELECT u.id, u.nombre, u.activo, u.password_hash, u.municipio_id,
            m.nombre || ' (' || d.nombre || ')' AS municipio,
            ARRAY(SELECT r.codigo FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                   WHERE ur.usuario_id = u.id ORDER BY r.codigo) AS roles
       FROM usuarios u
       JOIN municipios m ON m.id = u.municipio_id
       JOIN departamentos d ON d.id = m.departamento_id
      WHERE lower(u.email) = lower($1)
        FOR UPDATE OF u`,
    [datos.email],
  );

  if (!existente) {
    const municipio = await resolverMunicipio(tx, datos.municipio);
    const nuevo = await tx.fila<{ id: string }>(
      `INSERT INTO usuarios (nombre, email, telefono, password_hash, municipio_id)
       VALUES ($1, $2, '', $3, $4::uuid) RETURNING id`,
      [datos.nombre, datos.email, await hashClave(datos.clave, rondas), municipio.id],
    );
    if (!nuevo) throw new Error('El INSERT del administrador no devolvió id.');
    await tx.ejecutar('INSERT INTO usuarios_roles (usuario_id, rol_id) VALUES ($1::uuid, $2::uuid)', [
      nuevo.id,
      rol.id,
    ]);
    return {
      accion: 'creado',
      usuarioId: nuevo.id,
      nombre: datos.nombre,
      email: datos.email,
      municipio: municipio.etiqueta,
      cambios: [],
      rolesAnteriores: [],
    };
  }

  const incompatibles = existente.roles.filter((r) => !ROLES_ASCENDIBLES.has(r));
  if (incompatibles.length) {
    throw new ErrorAdministrador(
      'ROL_INCOMPATIBLE',
      `La cuenta ${datos.email} ya existe con el rol ${incompatibles.join(', ')}. Un usuario tiene un solo rol y esa cuenta ` +
        'perdería su tienda, establecimiento o ficha: usa otro correo para el administrador.',
    );
  }

  const cambios: CambioAdministrador[] = [];
  if (existente.roles.length !== 1 || existente.roles[0] !== 'admin') {
    await tx.ejecutar('DELETE FROM usuarios_roles WHERE usuario_id = $1::uuid', [existente.id]);
    await tx.ejecutar('INSERT INTO usuarios_roles (usuario_id, rol_id) VALUES ($1::uuid, $2::uuid)', [
      existente.id,
      rol.id,
    ]);
    cambios.push('rol');
  }
  if (!existente.activo) cambios.push('activo');
  if (existente.nombre !== datos.nombre) cambios.push('nombre');
  const nuevoHash = (await bcrypt.compare(datos.clave, existente.passwordHash))
    ? null
    : await hashClave(datos.clave, rondas);
  if (nuevoHash) cambios.push('clave');
  let municipio = { id: existente.municipioId, etiqueta: existente.municipio };
  if (datos.municipio) {
    const pedido = await resolverMunicipio(tx, datos.municipio);
    if (pedido.id !== existente.municipioId) {
      municipio = pedido;
      cambios.push('municipio');
    }
  }

  if (cambios.some((c) => c !== 'rol')) {
    await tx.ejecutar(
      `UPDATE usuarios
          SET activo = true,
              nombre = $2,
              password_hash = COALESCE($3, password_hash),
              municipio_id = $4::uuid
        WHERE id = $1::uuid`,
      [existente.id, datos.nombre, nuevoHash, municipio.id],
    );
  }

  return {
    accion: cambios.length ? 'actualizado' : 'sin_cambios',
    usuarioId: existente.id,
    nombre: datos.nombre,
    email: datos.email,
    municipio: municipio.etiqueta,
    cambios,
    rolesAnteriores: existente.roles,
  };
}

/**
 * Crea o asciende al administrador en una transacción. Valida y limpia los datos otra vez (quien llame puede no haberlo
 * hecho). Lanza `ErrorAdministrador` en los casos esperados.
 */
export async function crearAdministrador(
  pool: Pool,
  crudos: DatosAdministrador,
  rondasBcrypt: number,
): Promise<ResultadoAdministrador> {
  const datos = validarDatos(crudos);
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await aplicar(new Consulta(cliente), datos, rondasBcrypt);
    await cliente.query('COMMIT');
    return resultado;
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => undefined);
    const pg = e as { code?: string; constraint?: string };
    // Otro proceso creó la misma cuenta entre la consulta y el INSERT.
    if (pg.code === '23505' && pg.constraint === 'usuarios_email_uk') {
      throw new ErrorAdministrador(
        'EMAIL_EN_USO',
        'Esa cuenta se creó al mismo tiempo desde otro proceso: vuelve a ejecutar el comando.',
      );
    }
    // Sin la extensión o las tablas de la 0001.
    if (pg.code === '42P01' || pg.code === '42883') {
      throw new ErrorAdministrador(
        'BASE_SIN_MIGRAR',
        'La base no tiene el esquema de Zu Agro: aplica primero las migraciones.',
      );
    }
    throw e;
  } finally {
    cliente.release();
  }
}

const NOMBRES_DE_CAMBIO: Record<CambioAdministrador, string> = {
  rol: 'rol de administrador',
  activo: 'cuenta reactivada',
  nombre: 'nombre',
  clave: 'contraseña',
  municipio: 'municipio',
};

/** Líneas para la terminal. Nunca incluyen la contraseña ni su hash. */
export function describirResultado(r: ResultadoAdministrador): string[] {
  const cuenta = `${r.nombre} <${r.email}>`;
  if (r.accion === 'creado') {
    return [
      `Administrador creado: ${cuenta}.`,
      `Municipio: ${r.municipio} (para otro, repite el comando con ADMIN_MUNICIPIO=<código DANE o nombre>).`,
      'Ya se puede iniciar sesión en Zu Agro con ese correo y la contraseña que escribiste.',
    ];
  }
  if (r.accion === 'sin_cambios') {
    return [`La cuenta ${cuenta} ya era administradora, activa y con esa contraseña: no hubo cambios.`];
  }
  const lineas = [
    `La cuenta ${cuenta} quedó como administradora.`,
    `Cambios: ${r.cambios.map((c) => NOMBRES_DE_CAMBIO[c]).join(', ')}.`,
  ];
  if (r.cambios.includes('rol') && r.rolesAnteriores.length) {
    lineas.push(`Antes tenía el rol ${r.rolesAnteriores.join(', ')}: un usuario tiene un solo rol, ya no lo tiene.`);
  }
  return lineas;
}
