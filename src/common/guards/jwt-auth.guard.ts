import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Entorno } from '../../config/entorno.js';
import { ES_PUBLICA } from '../decorators/public.decorator.js';
import { Errores } from '../exceptions/api-error.js';
import type { PayloadAcceso, SolicitudAutenticada } from '../types/usuario-autenticado.js';

/**
 * Guarda global (APP_GUARD): toda ruta exige un JWT de acceso válido salvo las marcadas con `@Publica()`.
 * En rutas públicas, un token válido se adjunta igual y uno inválido se ignora.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Entorno, true>,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const esPublica = this.reflector.getAllAndOverride<boolean>(ES_PUBLICA, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    const req = contexto.switchToHttp().getRequest<SolicitudAutenticada>();
    const token = this.extraerToken(req);

    if (!token) {
      if (esPublica) return true;
      throw Errores.noAutenticado();
    }

    try {
      const payload = await this.jwt.verifyAsync<PayloadAcceso>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      });
      if (payload.typ !== 'access') throw new Error('Tipo de token incorrecto');
      req.user = { id: payload.sub, nombre: payload.nombre, roles: payload.roles, aliadoId: payload.aliadoId };
      return true;
    } catch (e) {
      if (esPublica) return true;
      throw e instanceof Error && e.name === 'TokenExpiredError' ? Errores.sesionExpirada() : Errores.noAutenticado();
    }
  }

  private extraerToken(req: SolicitudAutenticada): string | undefined {
    const [tipo, token] = req.headers.authorization?.split(' ') ?? [];
    return tipo === 'Bearer' && token ? token : undefined;
  }
}
