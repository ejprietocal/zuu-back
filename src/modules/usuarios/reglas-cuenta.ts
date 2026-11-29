import bcrypt from 'bcryptjs';

/**
 * Reglas de una cuenta que comparten el registro público (`POST /auth/register`, `RegistroDto` y `UsuariosService`) y el
 * comando `npm run admin:crear` (`src/database/administrador`). Si cambian, cambian para los dos.
 */

/** Largo mínimo de la contraseña (si no: `CLAVE_DEBIL`). */
export const MIN_CLAVE = 8;
/** Largo máximo de la contraseña (`@MaxLength` del DTO). */
export const MAX_CLAVE = 128;
/** Largo máximo del nombre. */
export const MAX_NOMBRE = 120;
/** Largo máximo del correo. */
export const MAX_EMAIL = 254;

/** El correo se guarda sin espacios y en minúsculas (el índice único `usuarios_email_uk` ya ignora mayúsculas). */
export const normalizarEmail = (email: string): string => email.trim().toLowerCase();

/** Hash bcrypt de la contraseña con el costo `BCRYPT_ROUNDS` del entorno. */
export const hashClave = (clave: string, rondas: number): Promise<string> => bcrypt.hash(clave, rondas);
