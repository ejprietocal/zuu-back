import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { SolicitudAutenticada } from '../../common/types/usuario-autenticado.js';
import { ErroresTienda } from './mi-tienda.errores.js';

/**
 * Inyecta el `aliadoId` (la tienda) del vendedor de la sesión. Todo «mi tienda» se limita a esa tienda: el id nunca
 * viaja en la URL ni en el cuerpo, sale del token. Un vendedor sin tienda vinculada recibe `SIN_PERMISO`.
 */
export const TiendaActual = createParamDecorator((_dato: unknown, ctx: ExecutionContext): string => {
  const aliadoId = ctx.switchToHttp().getRequest<SolicitudAutenticada>().user?.aliadoId;
  if (!aliadoId) throw ErroresTienda.sinTienda();
  return aliadoId;
});
