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
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  /** Segundos de vigencia del token de acceso. */
  JWT_ACCESS_TTL: number;
  /** Segundos de vigencia del token de refresco. */
  JWT_REFRESH_TTL: number;
  BCRYPT_ROUNDS: number;
  THROTTLE_LOGIN_LIMIT: number;
  THROTTLE_GENERAL_LIMIT: number;
}

type Crudo = Record<string, unknown>;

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

  const entorno: Entorno = {
    NODE_ENV: modo as Entorno['NODE_ENV'],
    PORT: entero('PORT', 3000, 1),
    CORS_ORIGINS: texto('CORS_ORIGINS', 'http://localhost:4200')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    DB_HOST: texto('DB_HOST', 'localhost'),
    DB_PORT: entero('DB_PORT', 5433, 1),
    DB_USER: texto('DB_USER'),
    DB_PASSWORD: texto('DB_PASSWORD'),
    DB_NAME: texto('DB_NAME'),
    JWT_ACCESS_SECRET: secreto('JWT_ACCESS_SECRET'),
    JWT_REFRESH_SECRET: secreto('JWT_REFRESH_SECRET'),
    JWT_ACCESS_TTL: entero('JWT_ACCESS_TTL', 900, 60),
    JWT_REFRESH_TTL: entero('JWT_REFRESH_TTL', 604800, 300),
    BCRYPT_ROUNDS: entero('BCRYPT_ROUNDS', 10, 4),
    THROTTLE_LOGIN_LIMIT: entero('THROTTLE_LOGIN_LIMIT', 10, 1),
    THROTTLE_GENERAL_LIMIT: entero('THROTTLE_GENERAL_LIMIT', 120, 1),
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
