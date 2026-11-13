import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Publica } from '../../common/decorators/public.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import { FiltroPlanesPublicosDto } from './dto/membresias.dto.js';
import { PlanMembresiaDto } from './dto/membresias-respuestas.dto.js';
import { MembresiasService } from './membresias.service.js';

/**
 * Planes de membresía para el público (página `/planes`, registro). El repo solo tiene `@Publica()` (fija `true`): las
 * rutas privadas del módulo viven en otros controladores (`/membresias/mia`, `/admin/membresias/*`).
 */
@ApiTags('Membresías')
@Publica()
@Controller('membresias/planes')
export class MembresiasPublicoController {
  constructor(private readonly membresias: MembresiasService) {}

  @Get()
  @ApiOperation({
    summary: 'Planes de membresía',
    description:
      'Solo los planes activos, del más económico al más caro dentro de su orden. Con `rol` (`vendedor`, `anfitrion`, ' +
      '`profesional` o `transportador`) devuelve únicamente los que lo incluyen.',
  })
  @ApiOkResponse({ type: PlanMembresiaDto, isArray: true })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (rol fuera del vocabulario)', type: ErrorApiDto })
  planes(@Query() filtro: FiltroPlanesPublicosDto): Promise<PlanMembresiaDto[]> {
    return this.membresias.planes(filtro.rol);
  }
}
