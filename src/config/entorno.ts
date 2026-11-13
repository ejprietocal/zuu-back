/**
 * Variables de entorno tipadas y validadas. Sin dependencias de Nest para que también las use la línea de comandos
 * de base de datos (migraciones y seeds). Si algo falta o está mal, el arranque falla con un mensaje claro.
 */
export interface Entorno {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  CORS_ORIGINS: string[];
  DB_HOST: string;
  DB_PORT: number;
  DB_USER: string;
  DB_PASSWORD: string;
  DB_NAME: string;
  /** Saltos de proxy inverso confiables (Traefik de Easypanel = 1) para leer la IP real del cliente. 0 = sin proxy. */
  TRUST_PROXY: number;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  /** Segundos de vigencia del token de acceso. */
  JWT_ACCESS_TTL: number;
  /** Segundos de vigencia del token de refresco. */
  JWT_REFRESH_TTL: number;
  BCRYPT_ROUNDS: number;
  THROTTLE_LOGIN_LIMIT: number;
  THROTTLE_GENERAL_LIMIT: number;
  /** Registros de contacto con profesionales (`POST /profesionales/:id/contactos`) por minuto y por IP. */
  THROTTLE_CONTACTOS_LIMIT: number;
  /** Solicitudes de visitantes a un establecimiento de Experiencias (`POST /experiencias/establecimientos/:slug/solicitudes`) por minuto y por IP. */
  THROTTLE_SOLICITUDES_LIMIT: number;
  /** Eventos de interés (vista, WhatsApp, teléfono) de Experiencias (`POST /experiencias/establecimientos/:slug/eventos`) por minuto y por IP. */
  THROTTLE_EVENTOS_LIMIT: number;
}

type Crudo = Record<string, unknown>;

/** Partes de una URL de conexión `postgres://usuario:clave@host:puerto/base` (la que entrega Easypanel). */
export interface PartesDatabaseUrl {
  host: string;
  port: number;
  user: string;
  password: string;
  name: string;
}

/** Interpreta `DATABASE_URL`; devuelve `undefined` si no hay o es inválida (el error se reporta aparte). */
export function parsearDatabaseUrl(valor: unknown): PartesDatabaseUrl | undefined {
  if (typeof valor !== 'string' || valor.trim() === '') return undefined;
  try {
    const url = new URL(valor.trim());
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) return undefined;
    return {
      host: url.hostname,
      port: url.port ? Number(url.port) : 5432,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      name: decodeURIComponent(url.pathname.replace(/^\//, '')),
    };
  } catch {
    return undefined;
  }
}

const SECRETOS_DE_EJEMPLO = ['cambia-este-secreto', 'dev-zuagroo'];

export function validarEntorno(env: Crudo): Entorno {
  const problemas: string[] = [];

  const texto = (clave: string, defecto?: string): string => {
    const valor = env[clave];
    if (typeof valor === 'string' && valor.trim() !== '') return valor.trim();
    if (defecto !== undefined) return defecto;
    problemas.push(`${clave} es obligatoria.`);
    return '';
  };

  const entero = (clave: string, defecto: number, minimo = 0): number => {
    const valor = env[clave];
    if (valor === undefined || valor === '') return defecto;
    const n = Number(valor);
    if (!Number.isInteger(n) || n < minimo) {
      problemas.push(`${clave} debe ser un entero mayor o igual a ${minimo}.`);
      return defecto;
    }
    return n;
  };

  const modo = texto('NODE_ENV', 'development');
  if (!['development', 'test', 'production'].includes(modo)) {
    problemas.push('NODE_ENV debe ser development, test o production.');
  }
  const produccion = modo === 'production';

  const secreto = (clave: string): string => {
    const valor = texto(clave, produccion ? undefined : '');
    if (valor === '') {
      problemas.push(`${clave} es obligatoria (mínimo 32 caracteres).`);
    } else if (valor.length < 32) {
      problemas.push(`${clave} debe tener al menos 32 caracteres.`);
    } else if (produccion && SECRETOS_DE_EJEMPLO.some((s) => valor.startsWith(s))) {
      problemas.push(`${clave} usa un valor de ejemplo: genera uno aleatorio para producción.`);
    }
    return valor;
  };

  // `DATABASE_URL` (Easypanel) aporta los valores que no vengan en DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME.
  const url = parsearDatabaseUrl(env['DATABASE_URL']);
  const urlCruda = env['DATABASE_URL'];
  if (typeof urlCruda === 'string' && urlCruda.trim() !== '' && !url) {
    problemas.push('DATABASE_URL no es válida (formato: postgres://usuario:clave@host:5432/base).');
  }

  const entorno: Entorno = {
    NODE_ENV: modo as Entorno['NODE_ENV'],
    PORT: entero('PORT', 3000, 1),
    CORS_ORIGINS: texto('CORS_ORIGINS', 'http://localhost:4200')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    DB_HOST: texto('DB_HOST', url?.host ?? 'localhost'),
    DB_PORT: entero('DB_PORT', url?.port ?? 5433, 1),
    DB_USER: texto('DB_USER', url?.user),
    DB_PASSWORD: texto('DB_PASSWORD', url?.password),
    DB_NAME: texto('DB_NAME', url?.name),
    TRUST_PROXY: entero('TRUST_PROXY', produccion ? 1 : 0, 0),
    JWT_ACCESS_SECRET: secreto('JWT_ACCESS_SECRET'),
    JWT_REFRESH_SECRET: secreto('JWT_REFRESH_SECRET'),
    JWT_ACCESS_TTL: entero('JWT_ACCESS_TTL', 900, 60),
    JWT_REFRESH_TTL: entero('JWT_REFRESH_TTL', 604800, 300),
    BCRYPT_ROUNDS: entero('BCRYPT_ROUNDS', 10, 4),
    THROTTLE_LOGIN_LIMIT: entero('THROTTLE_LOGIN_LIMIT', 10, 1),
    THROTTLE_GENERAL_LIMIT: entero('THROTTLE_GENERAL_LIMIT', 120, 1),
    THROTTLE_CONTACTOS_LIMIT: entero('THROTTLE_CONTACTOS_LIMIT', 30, 1),
    THROTTLE_SOLICITUDES_LIMIT: entero('THROTTLE_SOLICITUDES_LIMIT', 5, 1),
    THROTTLE_EVENTOS_LIMIT: entero('THROTTLE_EVENTOS_LIMIT', 60, 1),
  };

  if (entorno.JWT_ACCESS_SECRET && entorno.JWT_ACCESS_SECRET === entorno.JWT_REFRESH_SECRET) {
    problemas.push('JWT_ACCESS_SECRET y JWT_REFRESH_SECRET deben ser distintos.');
  }

  if (problemas.length) {
    throw new Error(
      `Configuración de entorno inválida:\n - ${problemas.join('\n - ')}\nRevisa tu archivo .env (ver .env.example).`,
    );
  }
  return entorno;
}

/** Carga `.env` (si existe) en `process.env` y devuelve el entorno validado. Para scripts fuera de Nest. */
export function cargarEntornoDeArchivo(): Entorno {
  try {
    process.loadEnvFile('.env');
  } catch {
    /* sin .env: se usan las variables ya presentes en el proceso */
  }
  return validarEntorno(process.env);
}
