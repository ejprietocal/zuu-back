import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { Errores } from '../exceptions/api-error.js';
import type { Rol } from '../types/rol.js';
import type { SolicitudAutenticada } from '../types/usuario-autenticado.js';

/** Guarda global (APP_GUARD) que aplica `@Roles()`. Va después de `JwtAuthGuard`. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const requeridos = this.reflector.getAllAndOverride<Rol[] | undefined>(ROLES_KEY, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (!requeridos?.length) return true;

    const usuario = contexto.switchToHttp().getRequest<SolicitudAutenticada>().user;
    if (!usuario) throw Errores.noAutenticado();
    if (!requeridos.some((rol) => usuario.roles.includes(rol))) throw Errores.sinPermiso();
    return true;
  }
}
