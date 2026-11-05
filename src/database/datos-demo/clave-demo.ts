/**
 * Contraseña ficticia de TODOS los usuarios de demostración y su hash bcrypt (coste 10, calculado UNA vez con
 * `bcryptjs`). Se reutiliza el mismo hash para que el SQL generado sea idéntico en cada corrida; un bcrypt nuevo
 * tendría una sal distinta cada vez. La prueba `clave-demo.spec.ts` comprueba que el hash corresponde a la contraseña.
 */
export const CLAVE_DEMO = 'demo1234';
export const HASH_CLAVE_DEMO = '$2b$10$g54yBKHyh8BOy7ZWsJkzwOyjSYQl5BCY3.ELzvwOYOAyFr84tTij.';
