import { applyDecorators } from '@nestjs/common';
import { ApiNotImplementedResponse, ApiOperation } from '@nestjs/swagger';
import { ErrorApiDto } from '../dto/error-api.dto.js';

/**
 * Marca un endpoint del contrato REST que existe como esqueleto (ruta + DTO + documentación) pero cuya lógica
 * llega después. Responde 501 con `{ codigo: 'NO_IMPLEMENTADO', mensaje: 'Pendiente de implementar en la Etapa 1.' }`.
 */
export const ApiPendiente = (resumen: string, descripcion = '') =>
  applyDecorators(
    ApiOperation({
      summary: `${resumen} [pendiente]`,
      description: `${descripcion ? `${descripcion}\n\n` : ''}**Pendiente de implementar en la Etapa 1.** La ruta, los DTO y los permisos ya están definidos; hoy responde 501.`,
    }),
    ApiNotImplementedResponse({ description: 'Pendiente de implementar en la Etapa 1.', type: ErrorApiDto }),
  );
