/**
 * `npm run admin:crear`: crea el primer administrador (o asciende a uno existente). Ver src/database/administrador.
 *
 *   npm run admin:crear                              pregunta nombre, correo y contraseña (oculta, con confirmación)
 *   ADMIN_NOMBRE=… ADMIN_EMAIL=… ADMIN_PASSWORD=… npm run admin:crear      sin preguntas
 *   ADMIN_MUNICIPIO=05001 …                          opcional: código DANE o nombre (por defecto, Bogotá D.C.)
 *
 * En la imagen Docker de producción no hay `tsx` ni código fuente, solo `dist/`:
 *
 *   node dist/database/cli/crear-admin.js            (o `npm run admin:crear:prod`)
 *
 * Usa la misma conexión que la API (DATABASE_URL o DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME) y el mismo BCRYPT_ROUNDS.
 * Nunca imprime la contraseña. Termina con código 1 si algo falla (y no deja nada a medias: todo va en una transacción).
 */
import { cargarEntornoDeArchivo } from '../../config/entorno.js';
import {
  crearAdministrador,
  describirResultado,
  ErrorAdministrador,
  origenDeLosDatos,
  pedirDatos,
  VARIABLES,
} from '../administrador/administrador-inicial.js';
import { preguntadorDeTerminal } from '../administrador/terminal.js';
import { crearPool } from '../pool.js';

/** Mensaje legible sin detalles internos (un error de conexión de Node puede llegar como AggregateError sin mensaje). */
function mensajeDe(e: unknown): string {
  if (e instanceof ErrorAdministrador) return e.message;
  const codigo = (e as { code?: string }).code;
  if (codigo === 'ECONNREFUSED' || codigo === 'ENOTFOUND' || codigo === 'ETIMEDOUT') {
    return `No se pudo conectar a PostgreSQL (${codigo}). Revisa DATABASE_URL o DB_HOST/DB_PORT y que la base esté encendida.`;
  }
  if (codigo === '28P01')
    return 'PostgreSQL rechazó el usuario o la contraseña de la base (DATABASE_URL o DB_USER/DB_PASSWORD).';
  if (codigo === '3D000') return 'La base de datos indicada no existe (DATABASE_URL o DB_NAME).';
  if (e instanceof Error && e.message) return e.message;
  return codigo ? `Error inesperado (${codigo}).` : 'Error inesperado.';
}

async function main(): Promise<void> {
  const entorno = cargarEntornoDeArchivo();
  const origen = origenDeLosDatos(process.env);

  let datos;
  if (origen.modo === 'entorno') {
    datos = origen.datos;
  } else {
    if (!process.stdin.isTTY) {
      throw new ErrorAdministrador(
        'SIN_TERMINAL',
        `No hay una terminal para preguntar los datos. Define ${VARIABLES.join(', ')} (y, si quieres, ADMIN_MUNICIPIO).`,
      );
    }
    console.log('Crear administrador de Zu Agro');
    console.log(`Base de datos: ${entorno.DB_NAME} en ${entorno.DB_HOST}:${entorno.DB_PORT}\n`);
    datos = await pedirDatos(preguntadorDeTerminal(), origen.municipio);
  }

  const pool = crearPool(entorno);
  try {
    const resultado = await crearAdministrador(pool, datos, entorno.BCRYPT_ROUNDS);
    for (const linea of describirResultado(resultado)) console.log(linea);
  } finally {
    await pool.end();
  }
}

main().catch((e: unknown) => {
  console.error(mensajeDe(e));
  process.exitCode = 1;
});
