import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Publica } from '../../common/decorators/public.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import {
  CompararProductoDto,
  ComparacionDto,
  FiltroProductosDto,
  MunicipioOpcionalDto,
  ProductoConAliadoDto,
} from './dto/producto.dto.js';
import { ProductosService } from './productos.service.js';

@ApiTags('Productos')
@Publica()
@Controller('productos')
export class ProductosController {
  constructor(private readonly productos: ProductosService) {}

  @Get()
  @ApiOperation({
    summary: 'Buscar productos',
    description:
      'Catálogo público (productos activos de tiendas aprobadas) con filtros, orden y paginación. ' +
      'Con `municipio` cada producto incluye distancia, si el proveedor entrega allí y el costo de envío estimado.',
  })
  @ApiRespuestaPaginada(ProductoConAliadoDto)
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA', type: ErrorApiDto })
  listar(@Query() filtro: FiltroProductosDto): Promise<Pagina<ProductoConAliadoDto>> {
    return this.productos.listar(filtro);
  }

  @Get(':idOSlug')
  @ApiOperation({
    summary: 'Detalle de un producto',
    description: 'Acepta UUID o slug. Incluye unidades, precios por volumen e inventario.',
  })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug del producto.', example: 'huevo-aa-cubeta-x30-san-isidro' })
  @ApiOkResponse({ type: ProductoConAliadoDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO', type: ErrorApiDto })
  obtener(@Param('idOSlug') idOSlug: string, @Query() consulta: MunicipioOpcionalDto): Promise<ProductoConAliadoDto> {
    return this.productos.obtener(idOSlug, consulta.municipio);
  }

  @Get(':idOSlug/comparar')
  @ApiOperation({
    summary: 'Comparar proveedores por costo total',
    description:
      'Compara el producto con sus equivalentes de otros proveedores: precio (con descuento por volumen) + transporte hasta el municipio de entrega. ' +
      'Las ofertas vienen ordenadas por costo total; las que no llegan al municipio van al final.',
  })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug del producto.', example: 'huevo-aa-cubeta-x30-san-isidro' })
  @ApiOkResponse({ type: ComparacionDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO o MUNICIPIO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (por ejemplo, falta `municipio`)', type: ErrorApiDto })
  comparar(@Param('idOSlug') idOSlug: string, @Query() consulta: CompararProductoDto): Promise<ComparacionDto> {
    return this.productos.comparar(idOSlug, consulta);
  }
}
