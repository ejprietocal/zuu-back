import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { SolicitudAutenticada, UsuarioAutenticado } from '../types/usuario-autenticado.js';

/** Inyecta el usuario autenticado (`undefined` en rutas públicas sin token). */
export const UsuarioActual = createParamDecorator(
  (_dato: unknown, ctx: ExecutionContext): UsuarioAutenticado | undefined => {
    return ctx.switchToHttp().getRequest<SolicitudAutenticada>().user;
  },
);
