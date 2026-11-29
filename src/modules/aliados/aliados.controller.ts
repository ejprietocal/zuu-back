import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Publica } from '../../common/decorators/public.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import { ProductoConAliadoDto } from '../productos/dto/producto.dto.js';
import { AliadosService } from './aliados.service.js';
import { AliadoDto, CalificacionDto, FiltroAliadosDto } from './dto/aliado.dto.js';
import { CatalogoTiendaDto, FiltroProductosTiendaDto, MuestraCatalogoDto } from './dto/catalogo-tienda.dto.js';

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
  @ApiOperation({
    summary: 'Catálogo de una tienda',
    description:
      'Productos activos de la tienda, paginados. `seccion` (UUID de una sección de la tienda u `otros`) filtra por las ' +
      'secciones de su catálogo propio y `q` busca dentro de la tienda.',
  })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug de la tienda.', example: 'san-isidro' })
  @ApiRespuestaPaginada(ProductoConAliadoDto)
  @ApiNotFoundResponse({ description: 'ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  productos(
    @Param('idOSlug') idOSlug: string,
    @Query() filtro: FiltroProductosTiendaDto,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ): Promise<Pagina<ProductoConAliadoDto>> {
    return this.aliados.productosDe(idOSlug, filtro, usuario);
  }

  @Get(':idOSlug/catalogo')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Vitrina por secciones',
    description:
      'El catálogo de la tienda agrupado por las secciones que ella misma creó (en su orden), cada una con su total y los ' +
      'primeros `muestra` productos; al final, «Otros productos» (los que no tienen sección). Las secciones vacías no salen.',
  })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug de la tienda.', example: 'san-isidro' })
  @ApiOkResponse({ type: CatalogoTiendaDto })
  @ApiNotFoundResponse({ description: 'ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  catalogo(
    @Param('idOSlug') idOSlug: string,
    @Query() { muestra }: MuestraCatalogoDto,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ): Promise<CatalogoTiendaDto> {
    return this.aliados.catalogo(idOSlug, muestra ?? 4, usuario);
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
