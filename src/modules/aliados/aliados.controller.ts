import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Publica } from '../../common/decorators/public.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { PaginacionDto } from '../../common/dto/paginacion.dto.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import { ProductoConAliadoDto } from '../productos/dto/producto.dto.js';
import { AliadosService } from './aliados.service.js';
import { AliadoDto, CalificacionDto, FiltroAliadosDto } from './dto/aliado.dto.js';

@ApiTags('Aliados (tiendas)')
@Publica()
@Controller('aliados')
export class AliadosController {
  constructor(private readonly aliados: AliadosService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar tiendas aprobadas',
    description: 'Ordenadas por calificación. Devuelve la lista completa (sin paginar), como el contrato del front.',
  })
  @ApiOkResponse({ type: [AliadoDto] })
  listar(@Query() filtro: FiltroAliadosDto): Promise<AliadoDto[]> {
    return this.aliados.listar(filtro);
  }

  @Get(':idOSlug')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Detalle de una tienda',
    description:
      'Acepta UUID o slug. Una tienda pendiente o suspendida solo la ven su dueño y el administrador (envía el token).',
  })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug de la tienda.', example: 'san-isidro' })
  @ApiOkResponse({ type: AliadoDto })
  @ApiNotFoundResponse({ description: 'ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  obtener(@Param('idOSlug') idOSlug: string, @UsuarioActual() usuario?: UsuarioAutenticado): Promise<AliadoDto> {
    return this.aliados.obtener(idOSlug, usuario);
  }

  @Get(':idOSlug/productos')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Catálogo de una tienda', description: 'Productos activos de la tienda, paginados.' })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug de la tienda.', example: 'san-isidro' })
  @ApiRespuestaPaginada(ProductoConAliadoDto)
  @ApiNotFoundResponse({ description: 'ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  productos(
    @Param('idOSlug') idOSlug: string,
    @Query() paginacion: PaginacionDto,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ): Promise<Pagina<ProductoConAliadoDto>> {
    return this.aliados.productosDe(idOSlug, paginacion, usuario);
  }

  @Get(':idOSlug/calificaciones')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Calificaciones de una tienda', description: 'Las más recientes primero.' })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug de la tienda.', example: 'san-isidro' })
  @ApiOkResponse({ type: [CalificacionDto] })
  @ApiNotFoundResponse({ description: 'ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  calificaciones(
    @Param('idOSlug') idOSlug: string,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ): Promise<CalificacionDto[]> {
    return this.aliados.calificaciones(idOSlug, usuario);
  }
}
