import { ROLES, type Rol } from '../../../common/types/rol.js';

/** Reglas del cambio de usuarios por el administrador (`PATCH /admin/usuarios/:id`). Espejo de `AdminMock.actualizarUsuario`. */

export interface CambioUsuario {
  activo?: boolean;
  rol?: string;
}

export interface UsuarioObjetivo {
  id: string;
  roles: readonly Rol[];
  /** Tienda vinculada (solo vendedores). */
  aliadoId?: string;
}

export type ProblemaCambio =
  'SIN_CAMBIOS' | 'ROL_INVALIDO' | 'NO_A_SI_MISMO_ACTIVO' | 'NO_A_SI_MISMO_ROL' | 'ALIADO_REQUERIDO';

export const esRol = (valor: string): valor is Rol => (ROLES as readonly string[]).includes(valor);

/**
 * Decide si el cambio es admisible. Un administrador no puede desactivarse ni cambiarse el rol a sí mismo (así siempre
 * queda al menos un administrador activo) y un usuario sin tienda no puede pasar a vendedor (las tiendas nacen en el
 * registro y las aprueba el administrador). Devuelve `undefined` si el cambio es válido.
 */
export function problemaDelCambio(
  adminId: string,
  objetivo: UsuarioObjetivo,
  cambio: CambioUsuario,
): ProblemaCambio | undefined {
  if (cambio.activo === undefined && cambio.rol === undefined) return 'SIN_CAMBIOS';
  if (cambio.rol !== undefined && !esRol(cambio.rol)) return 'ROL_INVALIDO';

  const cambiaRol = cambio.rol !== undefined && !(objetivo.roles.length === 1 && objetivo.roles[0] === cambio.rol);
  if (objetivo.id === adminId && cambio.activo === false) return 'NO_A_SI_MISMO_ACTIVO';
  if (objetivo.id === adminId && cambiaRol) return 'NO_A_SI_MISMO_ROL';
  if (cambio.rol === 'vendedor' && !objetivo.aliadoId) return 'ALIADO_REQUERIDO';
  return undefined;
}

/** ¿El cambio modifica el rol del usuario? */
export const cambiaElRol = (objetivo: UsuarioObjetivo, cambio: CambioUsuario): boolean =>
  cambio.rol !== undefined && !(objetivo.roles.length === 1 && objetivo.roles[0] === cambio.rol);
