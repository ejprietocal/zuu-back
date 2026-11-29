import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Publica } from '../../common/decorators/public.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import { ConsultaSugerenciasDto, SugerenciasDto } from './dto/sugerencias.dto.js';
import { SugerenciasRepository } from './sugerencias.repository.js';

@ApiTags('Catálogo')
@Publica()
@Controller('catalogo')
export class SugerenciasController {
  constructor(private readonly repo: SugerenciasRepository) {}

  @Get('sugerencias')
  @ApiOperation({
    summary: 'Sugerencias del buscador mientras se escribe',
    description:
      'Productos (uno por grupo de comparación, con cuántos proveedores lo venden y el menor precio), categorías y ' +
      'tiendas que coinciden con `q`, más el total de productos de la búsqueda completa. Misma regla de texto que ' +
      '`GET /productos?q=` (cada palabra, sin tildes, plurales sencillos). Con menos de 2 letras útiles responde vacío.',
  })
  @ApiOkResponse({ type: SugerenciasDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA', type: ErrorApiDto })
  sugerencias(@Query() consulta: ConsultaSugerenciasDto): Promise<SugerenciasDto> {
    return this.repo.sugerir(consulta.q, consulta.limite ?? 5);
  }
}
