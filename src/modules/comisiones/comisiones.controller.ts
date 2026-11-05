import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import { ComisionesService } from './comisiones.service.js';
import { ComisionDto, FiltroComisionesDto, FiltroLiquidacionesDto, LiquidacionDto } from './dto/comision.dto.js';

@ApiTags('Comisiones')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo vendedores y administradores)', type: ErrorApiDto })
@Roles('vendedor', 'admin')
@Controller()
export class ComisionesController {
  constructor(private readonly comisiones: ComisionesService) {}

  @Get('comisiones')
  @ApiOperation({
    summary: 'Listar comisiones',
    description:
      'El vendedor ve las de su tienda; el administrador, todas (o las de `?aliadoId=`). Más recientes primero. ' +
      'Se pagina de a 10 por defecto, hasta 500 por página.',
  })
  @ApiRespuestaPaginada(ComisionDto)
  listar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() filtro: FiltroComisionesDto,
  ): Promise<Pagina<ComisionDto>> {
    return this.comisiones.listar(usuario, filtro);
  }

  @Get('liquidaciones')
  @ApiOperation({
    summary: 'Listar liquidaciones',
    description:
      'Resumen mensual por tienda, sin paginar. Periodos recientes primero. El vendedor ve las de su tienda; ' +
      'el administrador, todas (o las de `?aliadoId=`), y puede filtrar por `estado` y `periodo`.',
  })
  @ApiOkResponse({ type: [LiquidacionDto] })
  liquidaciones(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() filtro: FiltroLiquidacionesDto,
  ): Promise<LiquidacionDto[]> {
    return this.comisiones.liquidaciones(usuario, filtro);
  }
}
