import { type CallHandler, type ExecutionContext, Injectable, Logger, type NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { type Observable, tap } from 'rxjs';
import type { SolicitudAutenticada } from '../types/usuario-autenticado.js';

/** Una línea por petición: método, ruta, estado, duración y usuario. Nunca registra cuerpos (pueden traer contraseñas). */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    if (contexto.getType() !== 'http') return siguiente.handle();
    const http = contexto.switchToHttp();
    const req = http.getRequest<SolicitudAutenticada>();
    const res = http.getResponse<Response>();
    const inicio = Date.now();
    const linea = (estado: number) =>
      `${req.method} ${req.originalUrl.split('?')[0]} ${estado} ${Date.now() - inicio}ms${req.user ? ` usuario=${req.user.id}` : ''}`;

    return siguiente.handle().pipe(
      tap({
        next: () => this.logger.log(linea(res.statusCode)),
        // El estado final de los errores lo fija el filtro global; aquí solo se deja constancia de que falló.
        error: (e: { status?: number }) => this.logger.warn(linea(e?.status ?? 500)),
      }),
    );
  }
}
