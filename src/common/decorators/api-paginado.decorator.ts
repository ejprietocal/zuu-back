import { applyDecorators, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, getSchemaPath } from '@nestjs/swagger';
import { MetaPaginaDto } from '../dto/paginacion.dto.js';

/** Documenta en Swagger una respuesta paginada `{ data: Modelo[], meta }`. */
export const ApiRespuestaPaginada = (modelo: Type<unknown>, descripcion = 'Página de resultados.') =>
  applyDecorators(
    ApiExtraModels(MetaPaginaDto, modelo),
    ApiOkResponse({
      description: descripcion,
      schema: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: { type: 'array', items: { $ref: getSchemaPath(modelo) } },
          meta: { $ref: getSchemaPath(MetaPaginaDto) },
        },
      },
    }),
  );
