import { SetMetadata } from '@nestjs/common';
import type { Rol } from '../types/rol.js';

export const ROLES_KEY = 'roles';

/** Restringe la ruta a usuarios que tengan al menos uno de estos roles. Sin `@Roles()`, basta con estar autenticado. */
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_KEY, roles);
